import {
  inventorySample,
  shopSample,
  type ProjectSchema,
} from '@codeflow/schema';
import {
  dockerAvailable,
  removeDir,
  run,
  startMysql,
  startServer,
  TEST_ADMIN,
  writeGenerated,
  type RunningServer,
  type TempMysql,
} from './harness';
import {
  adminTokens,
  call,
  callAs,
  createUserToken,
  login,
  type Json,
} from './http';

// Cùng schema mẫu nhưng chạy trên MySQL; inventory cho role user tạo Supplier (ownerOnly)
const asMysql = (schema: ProjectSchema): ProjectSchema => ({
  ...schema,
  meta: { ...schema.meta, database: 'mysql' },
});
const samples = [
  {
    name: 'shop',
    schema: asMysql(shopSample),
  },
  {
    name: 'inventory',
    schema: asMysql({
      ...inventorySample,
      permissions: {
        ...inventorySample.permissions,
        Supplier: { admin: 'CRUD', manager: 'CRUD', user: 'CRUD' },
      },
    }),
  },
];

const hasDocker = dockerAvailable();
if (!hasDocker) console.warn('Không có docker: bỏ qua test trên MySQL thật');

(hasDocker ? describe : describe.skip)('code sinh ra trên MySQL thật', () => {
  let mysql: TempMysql;
  const dirs: Record<string, string> = {};
  const servers: Record<string, RunningServer> = {};

  beforeAll(async () => {
    mysql = await startMysql();
    for (const { name, schema } of samples) {
      dirs[name] = await writeGenerated(schema);
      const backend = `${dirs[name]}/backend`;
      mysql.createDatabase(name);
      const env = {
        DATABASE_URL: mysql.url(name),
        RATE_LIMIT_PER_MIN: '1000',
        LOGIN_RATE_LIMIT_PER_MIN: '1000',
        JWT_SECRET: `test-secret-${name}-0123456789abcdef0123456789`,
        ADMIN_EMAIL: TEST_ADMIN.email,
        ADMIN_PASSWORD: TEST_ADMIN.password,
      };
      run(backend, 'npm', [
        'install',
        '--no-audit',
        '--no-fund',
        '--prefer-offline',
      ]);
      run(backend, 'npx', ['prisma', 'generate']);
      run(backend, 'npx', ['tsc', '--noEmit']);
      run(backend, 'npx', ['prisma', 'db', 'push'], env);
      run(backend, 'npm', ['run', 'build']);
      run(backend, 'node', ['dist/seed.js'], env);
      servers[name] = await startServer(backend, env);
      const res = await login(
        servers[name].base,
        TEST_ADMIN.email,
        TEST_ADMIN.password,
      );
      expect(res.status).toBe(200);
      adminTokens.set(servers[name].base, res.body.data.accessToken);
    }
  });

  afterAll(async () => {
    await Promise.all(Object.values(servers).map((s) => s.stop()));
    mysql?.stop();
    for (const dir of Object.values(dirs)) removeDir(dir);
  });

  describe('inventory: kiểu field, unique, tìm kiếm, ownerOnly', () => {
    const api = () => servers.inventory.base;

    it('health kiểm tra DB', async () => {
      const res = await call(api(), 'GET', '/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
    });

    it('tạo với default, enum, boolean, date, text dài và ký tự Unicode', async () => {
      const long = 'Ả'.repeat(20000);
      const res = await call(api(), 'POST', '/products', {
        name: 'Áo thun "cotton"',
        sku: 'A-1',
        price: 99.5,
        description: long,
        releasedAt: '2026-01-02',
      });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        quantity: 0,
        category: 'Other',
        inStock: true,
        price: 99.5,
        name: 'Áo thun "cotton"',
      });
      expect(res.body.data.description).toBe(long);
      expect(res.body.data.releasedAt).toBe('2026-01-02T00:00:00.000Z');
      const bad = await call(api(), 'POST', '/products', {
        name: 'X',
        sku: 'X-1',
        price: 1,
        category: 'Toys',
      });
      expect(bad.status).toBe(422);
    });

    it('409 trùng sku (tạo và sửa) kèm path của field', async () => {
      const dup = await call(api(), 'POST', '/products', {
        name: 'Khác',
        sku: 'A-1',
        price: 1,
      });
      expect(dup.status).toBe(409);
      expect(dup.body.error.code).toBe('CONFLICT');
      expect(dup.body.error.details[0].path).toBe('sku');
      const other = await call(api(), 'POST', '/products', {
        name: 'Chuột',
        sku: 'M-1',
        price: 150000,
        category: 'Electronics',
        quantity: 7,
      });
      const clash = await call(
        api(),
        'PUT',
        `/products/${other.body.data.id}`,
        {
          name: 'Chuột',
          sku: 'A-1',
          price: 1,
        },
      );
      expect(clash.status).toBe(409);
      expect(clash.body.error.details[0].path).toBe('sku');
    });

    it('tìm kiếm q và filter[...] không phân biệt hoa thường, sắp xếp theo số', async () => {
      const names = async (query: string) =>
        (await call(api(), 'GET', `/products?${query}`)).body.data.map(
          (p: Json) => p.sku,
        );
      expect(await names('q=áo')).toEqual(['A-1']);
      expect(await names('q=m-1')).toEqual(['M-1']);
      expect(await names('sort=price:desc')).toEqual(['M-1', 'A-1']);
      expect(await names('filter[name]=CHUỘT')).toEqual(['M-1']);
      expect(await names('filter[category]=Electronics')).toEqual(['M-1']);
      expect(await names('filter[inStock]=true&sort=price:asc')).toEqual([
        'A-1',
        'M-1',
      ]);
      expect(
        await names('filter[price][gte]=100&filter[price][lte]=200000'),
      ).toEqual(['M-1']);
      expect(await names('filter[releasedAt][gte]=2026-01-01')).toEqual([
        'A-1',
      ]);
      expect((await call(api(), 'GET', '/products?filter[x]=1')).status).toBe(
        400,
      );
      expect(
        (await call(api(), 'GET', '/products?filter[price]=abc')).status,
      ).toBe(422);
    });

    it('stats', async () => {
      const value = async (query: string) =>
        (await call(api(), 'GET', `/products/stats?${query}`)).body.data.value;
      expect(await value('metric=count')).toBe(2);
      expect(await value('metric=sum&field=quantity')).toBe(7);
      expect(await value('metric=max&field=price')).toBe(150000);
      expect(await value('metric=min&field=price')).toBe(99.5);
      expect(await value('metric=avg&field=price')).toBe(75049.75);
      expect(await value('metric=count&filter[category]=Other')).toBe(1);
      expect(await value('metric=sum&field=price&filter[sku]=zzz')).toBe(0);
      expect(await value('metric=avg&field=price&filter[sku]=zzz')).toBeNull();
    });

    it('xóa trả 204, đọc lại 404', async () => {
      const list = await call(api(), 'GET', '/products');
      for (const product of list.body.data) {
        expect(
          (await call(api(), 'DELETE', `/products/${product.id}`)).status,
        ).toBe(204);
        expect(
          (await call(api(), 'GET', `/products/${product.id}`)).status,
        ).toBe(404);
      }
    });

    it('đăng nhập, phân quyền và ownerOnly như trên Postgres', async () => {
      const user = await createUserToken(api(), 'u@x.com', 'user');
      const asUser = callAs(api(), user.token);
      expect((await asUser('GET', '/products')).status).toBe(200);
      expect(
        (await asUser('POST', '/products', { name: 'x', sku: 'x', price: 1 }))
          .status,
      ).toBe(403);

      const manager = await createUserToken(api(), 'm@x.com', 'manager');
      const asManager = callAs(api(), manager.token);
      const mine = await asUser('POST', '/suppliers', { companyName: 'Của U' });
      expect(mine.status).toBe(201);
      await asManager('POST', '/suppliers', { companyName: 'Của M' });
      expect(
        (await asUser('GET', '/suppliers')).body.data.map(
          (s: Json) => s.companyName,
        ),
      ).toEqual(['Của U']);
      expect(
        (await asManager('GET', `/suppliers/${mine.body.data.id}`)).status,
      ).toBe(404);
      const count = (as: typeof asUser) =>
        as('GET', '/suppliers/stats?metric=count').then(
          (r) => r.body.data.value,
        );
      expect(await count(asUser)).toBe(1);
      expect(await count(asManager)).toBe(1);
      expect(
        (await call(api(), 'GET', '/suppliers/stats?metric=count')).body.data
          .value,
      ).toBe(2);
    });
  });

  describe('shop: quan hệ Order.customer -> Customer', () => {
    const api = () => servers.shop.base;
    let customerId: string;
    let orderId: string;

    it('tạo Order với customerId: customer {id, label}', async () => {
      const customer = await call(api(), 'POST', '/customers', {
        name: 'Nguyễn Văn A',
        email: 'a@x.com',
      });
      customerId = customer.body.data.id;
      const order = await call(api(), 'POST', '/orders', {
        code: 'DH-1',
        customerId,
        total: 150000,
      });
      expect(order.status).toBe(201);
      expect(order.body.data.customer).toEqual({
        id: customerId,
        label: 'Nguyễn Văn A',
      });
      orderId = order.body.data.id;
      const list = await call(
        api(),
        'GET',
        `/orders?filter[customerId]=${customerId}`,
      );
      expect(list.body.data.map((o: Json) => o.code)).toEqual(['DH-1']);
      expect(list.body.data[0].customer.label).toBe('Nguyễn Văn A');
    });

    it('customerId sai: 422 path customerId; trùng code: 409', async () => {
      const bad = await call(api(), 'POST', '/orders', {
        code: 'DH-2',
        customerId: 'khong-co',
        total: 1,
      });
      expect(bad.status).toBe(422);
      expect(bad.body.error.details[0].path).toBe('customerId');
      const dup = await call(api(), 'POST', '/orders', {
        code: 'DH-1',
        customerId,
        total: 1,
      });
      expect(dup.status).toBe(409);
    });

    it('xóa Customer còn được tham chiếu: 409, sau khi xóa Order thì 204', async () => {
      const blocked = await call(api(), 'DELETE', `/customers/${customerId}`);
      expect(blocked.status).toBe(409);
      expect(blocked.body.error.code).toBe('CONFLICT');
      expect((await call(api(), 'DELETE', `/orders/${orderId}`)).status).toBe(
        204,
      );
      expect(
        (await call(api(), 'DELETE', `/customers/${customerId}`)).status,
      ).toBe(204);
    });
  });
});
