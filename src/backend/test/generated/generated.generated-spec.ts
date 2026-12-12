import {
  inventorySample,
  schoolAdminSample,
  shopSample,
  type ProjectSchema,
} from '@codeflow/schema';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import {
  dockerAvailable,
  freePort,
  removeDir,
  run,
  startPostgres,
  startServer,
  TEST_ADMIN,
  writeGenerated,
  type RunningServer,
  type TempPostgres,
} from './harness';
import {
  adminTokens,
  call,
  callAs,
  createUserToken,
  login,
  type Json,
} from './http';

// Bản inventory cho phép role user và manager tạo Supplier (ownerOnly) để kiểm tra lọc theo chủ sở hữu
const inventoryWithOwners: ProjectSchema = {
  ...inventorySample,
  permissions: {
    ...inventorySample.permissions,
    Supplier: { admin: 'CRUD', manager: 'CRUD', user: 'CRUD' },
  },
};

const samples = [
  { name: 'school', schema: schoolAdminSample },
  { name: 'inventory', schema: inventoryWithOwners },
  { name: 'shop', schema: shopSample },
];

const hasDocker = dockerAvailable();
if (!hasDocker)
  console.warn('Không có docker: bỏ qua test CRUD trên Postgres thật');

const dirs: Record<string, string> = {};
const backend = (name: string) => `${dirs[name]}/backend`;

beforeAll(async () => {
  for (const { name, schema } of samples)
    dirs[name] = await writeGenerated(schema);
});

afterAll(() => {
  for (const dir of Object.values(dirs)) removeDir(dir);
});

describe.each(samples)('code sinh ra từ $name', ({ name }) => {
  it('npm install, prisma generate và tsc --noEmit không lỗi', () => {
    run(backend(name), 'npm', [
      'install',
      '--no-audit',
      '--no-fund',
      '--prefer-offline',
    ]);
    run(backend(name), 'npx', ['prisma', 'generate']);
    run(backend(name), 'npx', ['tsc', '--noEmit']);
  });
});

describe.each(samples)('gói zip từ $name', ({ name }) => {
  it('có script, .env.example và compose hợp lệ', () => {
    for (const file of [
      'start.sh',
      'start.ps1',
      'start.bat',
      'stop.sh',
      '.env.example',
      'README.md',
      'backend/Dockerfile',
      'frontend/Dockerfile',
    ])
      expect(existsSync(`${dirs[name]}/${file}`)).toBe(true);
    expect(readFileSync(`${dirs[name]}/start.ps1`, 'utf8')).toContain('\r\n');
    run(dirs[name], 'bash', ['-n', 'start.sh']);
    run(dirs[name], 'bash', ['-n', 'stop.sh']);
  });

  (hasDocker ? it : it.skip)('docker compose config hợp lệ', () => {
    const dir = dirs[name];
    writeFileSync(`${dir}/.env`, readFileSync(`${dir}/.env.example`));
    const out = run(dir, 'docker', ['compose', 'config', '--format', 'json']);
    expect(Object.keys(JSON.parse(out).services).sort()).toEqual([
      'backend',
      'db',
      'frontend',
    ]);
  });
});

// Nặng (build 2 image, cần mạng): RUN_COMPOSE=1 pnpm --filter backend test:generated
(hasDocker && process.env.RUN_COMPOSE === '1' ? describe : describe.skip).each([
  'postgres',
  'mysql',
] as const)('docker compose up toàn bộ UserApp (%s)', (database) => {
  let appDir: string;
  const dir = () => appDir;
  const project = `cf-gen-${database}-${process.pid}-${Date.now() % 100000}`;
  const env = { COMPOSE_PROJECT_NAME: project };
  let base: string;

  beforeAll(async () => {
    appDir = await writeGenerated({
      ...schoolAdminSample,
      meta: { ...schoolAdminSample.meta, database },
    });
  });

  afterAll(() => {
    try {
      run(dir(), 'docker', ['compose', 'down', '-v', '--rmi', 'local'], env);
    } catch {
      // chưa dựng được hoặc đã gỡ
    }
    if (appDir) removeDir(appDir);
  });

  it('start.sh dựng 3 container, /api/health và frontend trả lời, stop.sh --purge dọn sạch', async () => {
    const frontendPort = await freePort();
    const dbPort = await freePort();
    const example = readFileSync(`${dir()}/.env.example`, 'utf8')
      .replace(/^FRONTEND_PORT=.*$/m, `FRONTEND_PORT=${frontendPort}`)
      .replace(/^DB_PORT=.*$/m, `DB_PORT=${dbPort}`);
    writeFileSync(`${dir()}/.env`, example);
    base = `http://127.0.0.1:${frontendPort}`;

    const out = run(dir(), 'bash', ['start.sh'], env);
    expect(out).toContain(`http://localhost:${frontendPort}`);
    expect(out).not.toContain(TEST_ADMIN.password);

    const health = await fetch(`${base}/api/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: 'ok' });
    const page = await fetch(`${base}/`);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('<div id="root">');

    const post = (token?: string) =>
      fetch(`${base}/api/students`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ name: 'An' }),
      });
    expect((await post()).status).toBe(401);

    // admin từ ADMIN_EMAIL/ADMIN_PASSWORD được seed khi container khởi động
    const loggedIn = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(TEST_ADMIN),
    });
    expect(loggedIn.status).toBe(200);
    const { accessToken, user } = (await loggedIn.json()).data;
    expect(user).toMatchObject({ email: TEST_ADMIN.email, role: 'admin' });
    expect((await post(accessToken)).status).toBe(201);

    execFileSync('bash', ['stop.sh', '--purge'], {
      cwd: dir(),
      env: { ...process.env, ...env },
      input: 'yes\n',
    });
    const left = run(dir(), 'docker', ['compose', 'ps', '-aq'], env);
    expect(left.trim()).toBe('');
  });
});

(hasDocker ? describe : describe.skip)('CRUD trên Postgres thật', () => {
  let pg: TempPostgres;
  const servers: Record<string, RunningServer> = {};
  const envs: Record<string, Record<string, string>> = {};

  const serverEnv = (name: string) => ({
    RATE_LIMIT_PER_MIN: '1000',
    LOGIN_RATE_LIMIT_PER_MIN: '1000',
    JWT_SECRET: `test-secret-${name}-0123456789abcdef0123456789`,
    ADMIN_EMAIL: TEST_ADMIN.email,
    ADMIN_PASSWORD: TEST_ADMIN.password,
  });

  beforeAll(async () => {
    pg = await startPostgres();
    for (const { name } of samples) {
      pg.createDatabase(name);
      const env = { ...serverEnv(name), DATABASE_URL: pg.url(name) };
      envs[name] = env;
      run(backend(name), 'npx', ['prisma', 'db', 'push'], env);
      run(backend(name), 'npm', ['run', 'build']);
      run(backend(name), 'node', ['dist/seed.js'], env);
      servers[name] = await startServer(backend(name), env);
      const res = await login(
        servers[name].base,
        TEST_ADMIN.email,
        TEST_ADMIN.password,
      );
      adminTokens.set(servers[name].base, res.body.data.accessToken);
    }
  });

  afterAll(async () => {
    await Promise.all(Object.values(servers).map((s) => s.stop()));
    pg?.stop();
  });

  describe('school: Student', () => {
    const api = () => servers.school.base;
    const ids: string[] = [];

    it('health kiểm tra DB và có X-Request-Id', async () => {
      const res = await call(api(), 'GET', '/health');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'ok' });
      expect(res.headers.get('x-request-id')).toBeTruthy();
    });

    it('tạo trả 201 và bỏ qua id/createdAt do client gửi', async () => {
      const res = await call(api(), 'POST', '/students', {
        id: 'x',
        createdAt: '2000-01-01',
        name: 'An',
        email: 'an@x.com',
        age: 20,
      });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        name: 'An',
        email: 'an@x.com',
        age: 20,
      });
      expect(res.body.data.id).not.toBe('x');
      expect(new Date(res.body.data.createdAt).getFullYear()).toBeGreaterThan(
        2020,
      );
      ids.push(res.body.data.id);
    });

    it('đọc một bản ghi', async () => {
      const res = await call(api(), 'GET', `/students/${ids[0]}`);
      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe('An');
    });

    it('danh sách phân trang, sắp xếp, tìm kiếm', async () => {
      for (const [name, email] of [
        ['Binh', 'b@x.com'],
        ['Chi', 'c@x.com'],
        ['Dung', 'd@x.com'],
      ]) {
        const res = await call(api(), 'POST', '/students', { name, email });
        ids.push(res.body.data.id);
      }
      const page2 = await call(
        api(),
        'GET',
        '/students?page=2&pageSize=2&sort=name:asc',
      );
      expect(page2.status).toBe(200);
      expect(page2.body.meta).toEqual({ page: 2, pageSize: 2, total: 4 });
      expect(page2.body.data.map((s: Json) => s.name)).toEqual(['Chi', 'Dung']);

      const desc = await call(
        api(),
        'GET',
        '/students?sort=name:desc&pageSize=1',
      );
      expect(desc.body.data[0].name).toBe('Dung');

      const found = await call(api(), 'GET', '/students?q=BINH');
      expect(found.body.meta.total).toBe(1);
      expect(found.body.data[0].name).toBe('Binh');
    });

    it('mặc định page 1, pageSize 10', async () => {
      const res = await call(api(), 'GET', '/students');
      expect(res.body.meta).toEqual({ page: 1, pageSize: 10, total: 4 });
    });

    it('sửa toàn bộ: field tùy chọn không gửi về null', async () => {
      const res = await call(api(), 'PUT', `/students/${ids[0]}`, {
        name: 'An Nguyen',
      });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        name: 'An Nguyen',
        email: null,
        age: null,
      });
    });

    it('422 khi thiếu field bắt buộc hoặc sai kiểu, kèm details', async () => {
      const missing = await call(api(), 'POST', '/students', {
        email: 'z@x.com',
      });
      expect(missing.status).toBe(422);
      expect(missing.body.error.code).toBe('VALIDATION_ERROR');
      expect(missing.body.error.details[0].path).toBe('name');

      const wrongType = await call(api(), 'POST', '/students', {
        name: 'Z',
        age: 'hai muoi',
      });
      expect(wrongType.status).toBe(422);
      expect(wrongType.body.error.details[0].path).toBe('age');

      const badQuery = await call(api(), 'GET', '/students?page=0');
      expect(badQuery.status).toBe(422);
      const badSort = await call(api(), 'GET', '/students?sort=secret:asc');
      expect(badSort.status).toBe(422);
    });

    it('409 khi trùng giá trị unique (tạo và sửa)', async () => {
      const dup = await call(api(), 'POST', '/students', {
        name: 'Khac',
        email: 'b@x.com',
      });
      expect(dup.status).toBe(409);
      expect(dup.body.error.code).toBe('CONFLICT');
      const dupUpdate = await call(api(), 'PUT', `/students/${ids[0]}`, {
        name: 'An',
        email: 'c@x.com',
      });
      expect(dupUpdate.status).toBe(409);
    });

    it('404 cho id không tồn tại và đường dẫn lạ', async () => {
      const requests: Array<[string, unknown?]> = [
        ['GET'],
        ['PUT', { name: 'x' }],
        ['DELETE'],
      ];
      for (const [method, body] of requests) {
        const res = await call(api(), method, '/students/khong-co', body);
        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');
      }
      expect((await call(api(), 'GET', '/khong-co')).status).toBe(404);
    });

    it('400 khi JSON hỏng', async () => {
      const res = await call(api(), 'POST', '/students', undefined, '{bad');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('BAD_REQUEST');
    });

    it('chặn body sai định dạng, quá lớn và dữ liệu NUL mà không lộ lỗi nội bộ', async () => {
      const large = await call(api(), 'POST', '/students', {
        name: 'x'.repeat(1_048_576),
      });
      expect(large.status).toBe(413);
      const wrongType = await fetch(`${api()}/students`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminTokens.get(api())}`,
          'Content-Type': 'text/plain',
        },
        body: '{"name":"Không phải JSON media type"}',
      });
      expect(wrongType.status).toBe(415);
      const nul = await call(api(), 'POST', '/students', {
        name: 'Tiếng Việt\0',
      });
      expect(nul.status).toBe(422);
      expect(nul.body.error).toMatchObject({
        code: 'VALIDATION_ERROR',
        details: [{ path: 'name' }],
      });
      expect(JSON.stringify(nul.body)).not.toMatch(/Prisma|stack|passwordHash/);
    });

    it('không nhận token trên URL, kể cả khi token hợp lệ', async () => {
      const token = adminTokens.get(api());
      const res = await callAs(api(), null)(
        'GET',
        `/students?access_token=${token}`,
      );
      expect(res.status).toBe(401);
      expect(res.body.error).toMatchObject({
        code: 'UNAUTHENTICATED',
        details: [],
      });
    });

    it('xóa trả 204 rồi đọc lại 404', async () => {
      const del = await call(api(), 'DELETE', `/students/${ids[0]}`);
      expect(del.status).toBe(204);
      expect(del.body).toBeUndefined();
      expect((await call(api(), 'GET', `/students/${ids[0]}`)).status).toBe(
        404,
      );
    });
  });

  describe('inventory: Product, Category, Supplier', () => {
    const api = () => servers.inventory.base;

    it('điền default cho quantity, category, inStock', async () => {
      const res = await call(api(), 'POST', '/products', {
        name: 'Chuột',
        sku: 'M-1',
        price: 150000,
      });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        quantity: 0,
        category: 'Other',
        inStock: true,
        description: null,
      });
    });

    it('enum, boolean, date, number', async () => {
      const ok = await call(api(), 'POST', '/products', {
        name: 'Áo',
        sku: 'A-1',
        price: 99.5,
        quantity: 3,
        category: 'Clothing',
        inStock: false,
        releasedAt: '2026-01-02',
        description: 'Áo "thun" \'cotton\'',
      });
      expect(ok.status).toBe(201);
      expect(ok.body.data).toMatchObject({
        price: 99.5,
        category: 'Clothing',
        inStock: false,
      });
      expect(ok.body.data.releasedAt).toBe('2026-01-02T00:00:00.000Z');

      const badEnum = await call(api(), 'POST', '/products', {
        name: 'X',
        sku: 'X-1',
        price: 1,
        category: 'Toys',
      });
      expect(badEnum.status).toBe(422);
      expect(badEnum.body.error.details[0].path).toBe('category');
      expect(
        (
          await call(api(), 'POST', '/products', {
            name: 'X',
            sku: 'X-2',
            price: 1,
            inStock: 'yes',
          })
        ).status,
      ).toBe(422);
      expect(
        (
          await call(api(), 'POST', '/products', {
            name: 'X',
            sku: 'X-3',
            price: 1,
            releasedAt: 'khong-phai-ngay',
          })
        ).status,
      ).toBe(422);
      expect(
        (
          await call(api(), 'POST', '/products', {
            name: 'X',
            sku: '',
            price: 1,
          })
        ).status,
      ).toBe(422);
    });

    it('409 trùng sku, sắp xếp theo số, tìm kiếm trên sku', async () => {
      const dup = await call(api(), 'POST', '/products', {
        name: 'Khác',
        sku: 'M-1',
        price: 1,
      });
      expect(dup.status).toBe(409);
      expect(dup.body.error.details[0].path).toBe('sku');

      const sorted = await call(api(), 'GET', '/products?sort=price:desc');
      expect(sorted.body.data.map((p: Json) => p.sku)).toEqual(['M-1', 'A-1']);
      const found = await call(api(), 'GET', '/products?q=a-1');
      expect(found.body.data.map((p: Json) => p.sku)).toEqual(['A-1']);
    });

    it('số nhiều bất quy tắc: /categories', async () => {
      const created = await call(api(), 'POST', '/categories', {
        title: 'Văn phòng phẩm',
      });
      expect(created.status).toBe(201);
      const list = await call(api(), 'GET', '/categories');
      expect(list.body.meta.total).toBe(1);
      expect(
        (await call(api(), 'DELETE', `/categories/${created.body.data.id}`))
          .status,
      ).toBe(204);
    });

    it('entity ownerOnly gán ownerId là người tạo', async () => {
      const me = await call(api(), 'GET', '/auth/me');
      const created = await call(api(), 'POST', '/suppliers', {
        companyName: 'ACME',
        ownerId: 'gia-mao',
      });
      expect(created.status).toBe(201);
      expect(created.body.data).toMatchObject({
        companyName: 'ACME',
        active: true,
        ownerId: me.body.data.id,
      });
      const updated = await call(
        api(),
        'PUT',
        `/suppliers/${created.body.data.id}`,
        { companyName: 'ACME 2', active: false },
      );
      expect(updated.body.data.active).toBe(false);
      expect(updated.body.data.ownerId).toBe(me.body.data.id);
    });
  });
  describe('school: đăng nhập, phân quyền và quản lý người dùng', () => {
    const api = () => servers.school.base;
    const anonymous = () => callAs(api(), null);
    let viewer: { id: string; token: string; password: string };

    it('health công khai, route nghiệp vụ cần token', async () => {
      expect((await anonymous()('GET', '/health')).status).toBe(200);
      for (const [method, path] of [
        ['GET', '/students'],
        ['POST', '/students'],
        ['GET', '/users'],
        ['GET', '/auth/me'],
      ]) {
        const res = await anonymous()(
          method,
          path,
          method === 'POST' ? {} : undefined,
        );
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHENTICATED');
      }
      const bad = await call(
        api(),
        'GET',
        '/students',
        undefined,
        undefined,
        'khong.phai.jwt',
      );
      expect(bad.status).toBe(401);
    });

    it('đăng nhập: sai mật khẩu 401, đúng trả token và user, không lộ passwordHash', async () => {
      expect(
        (await login(api(), TEST_ADMIN.email, 'sai-mat-khau')).status,
      ).toBe(401);
      expect(
        (await login(api(), 'khong-co@x.com', 'Passw0rd-user')).status,
      ).toBe(401);
      const ok = await login(
        api(),
        TEST_ADMIN.email.toUpperCase(),
        TEST_ADMIN.password,
      );
      expect(ok.status).toBe(200);
      expect(ok.body.data).toMatchObject({
        user: { email: TEST_ADMIN.email, role: 'admin' },
      });
      expect(ok.body.data.accessToken).toBeTruthy();
      expect(ok.body.data.refreshToken).toBeTruthy();
      expect(JSON.stringify(ok.body)).not.toContain('passwordHash');
      const me = await call(api(), 'GET', '/auth/me');
      expect(me.body.data).toMatchObject({
        email: TEST_ADMIN.email,
        role: 'admin',
      });
    });

    it('role user chỉ đọc: GET 200, POST/PUT/DELETE 403', async () => {
      viewer = await createUserToken(api(), 'viewer@x.com', 'user');
      const asViewer = callAs(api(), viewer.token);
      const created = await call(api(), 'POST', '/students', { name: 'Gốc' });
      const id = created.body.data.id;
      expect((await asViewer('GET', '/students')).status).toBe(200);
      expect((await asViewer('GET', `/students/${id}`)).status).toBe(200);
      for (const [method, path, body] of [
        ['POST', '/students', { name: 'X' }],
        ['PUT', `/students/${id}`, { name: 'X' }],
        ['DELETE', `/students/${id}`, undefined],
      ] as const) {
        const res = await asViewer(method, path, body);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('FORBIDDEN');
      }
      expect((await call(api(), 'GET', `/students/${id}`)).status).toBe(200);
    });

    it('register không tồn tại khi allowSelfRegister tắt', async () => {
      const res = await anonymous()('POST', '/auth/register', {
        email: 'tu-do@x.com',
        password: 'Passw0rd-user',
      });
      expect(res.status).toBe(404);
    });

    it('chỉ admin dùng được /users', async () => {
      const asViewer = callAs(api(), viewer.token);
      expect((await asViewer('GET', '/users')).status).toBe(403);
      expect(
        (
          await asViewer('POST', '/users', {
            email: 'a@x.com',
            password: 'Passw0rd-user',
            role: 'user',
          })
        ).status,
      ).toBe(403);
      const list = await call(api(), 'GET', '/users');
      expect(list.status).toBe(200);
      expect(list.body.data.map((u: Json) => u.email)).toEqual(
        expect.arrayContaining([TEST_ADMIN.email, 'viewer@x.com']),
      );
      expect(JSON.stringify(list.body)).not.toContain('passwordHash');
    });

    it('tạo user: admin tạo được mọi role kể cả admin, role phải tồn tại, email không trùng', async () => {
      const body = { email: 'n@x.com', password: 'Passw0rd-user' };
      const asAdmin = await call(api(), 'POST', '/users', {
        ...body,
        email: 'second-admin@x.com',
        role: 'admin',
      });
      expect(asAdmin.status).toBe(201);
      expect(asAdmin.body.data.role).toBe('admin');
      const secondLogin = await login(
        api(),
        'second-admin@x.com',
        body.password,
      );
      expect(secondLogin.status).toBe(200);
      expect(
        (
          await call(api(), 'PUT', `/users/${asAdmin.body.data.id}/role`, {
            role: 'user',
          })
        ).status,
      ).toBe(200);
      expect(
        (
          await callAs(api(), secondLogin.body.data.accessToken)(
            'GET',
            '/users',
          )
        ).status,
      ).toBe(403);
      const unknown = await call(api(), 'POST', '/users', {
        ...body,
        role: 'ghost',
      });
      expect(unknown.status).toBe(422);
      expect(unknown.body.error.details[0].path).toBe('role');
      const weak = await call(api(), 'POST', '/users', {
        ...body,
        password: '123',
        role: 'user',
      });
      expect(weak.status).toBe(422);
      const dup = await call(api(), 'POST', '/users', {
        ...body,
        email: 'viewer@x.com',
        role: 'user',
      });
      expect(dup.status).toBe(409);
    });

    it('không tự đổi role hay khóa chính mình', async () => {
      const me = (await call(api(), 'GET', '/auth/me')).body.data;
      expect(
        (await call(api(), 'PUT', `/users/${me.id}/role`, { role: 'user' }))
          .status,
      ).toBe(403);
      expect(
        (await call(api(), 'PUT', `/users/${me.id}/status`, { active: false }))
          .status,
      ).toBe(403);
      expect(
        (
          await call(api(), 'PUT', `/users/${viewer.id}/role`, {
            role: 'ghost',
          })
        ).status,
      ).toBe(422);
      expect(
        (await call(api(), 'PUT', '/users/khong-co/role', { role: 'user' }))
          .status,
      ).toBe(404);
    });

    it('hai admin thao tác đồng thời vẫn còn một admin đang hoạt động', async () => {
      const school = api();
      const original = (await call(school, 'GET', '/auth/me')).body.data;
      const second = await createUserToken(
        school,
        'parallel-admin@x.com',
        'admin',
      );
      const asSecond = callAs(school, second.token);
      const outcomes = await Promise.all([
        call(school, 'PUT', `/users/${second.id}/role`, { role: 'user' }),
        asSecond('PUT', `/users/${original.id}/status`, { active: false }),
      ]);
      expect(
        outcomes
          .map(({ status }) => status)
          .sort((left, right) => left - right),
      ).toEqual([200, 403]);
      const win = outcomes[0].status === 200;
      const admin = win ? callAs(school, adminTokens.get(school)!) : asSecond;
      const list = await admin('GET', '/users?pageSize=100');
      expect(
        list.body.data.filter(
          (user: Json) => user.role === 'admin' && user.active,
        ),
      ).toHaveLength(1);
      if (!win) {
        expect(
          (await admin('PUT', `/users/${original.id}/status`, { active: true }))
            .status,
        ).toBe(200);
        const loggedIn = await login(
          school,
          TEST_ADMIN.email,
          TEST_ADMIN.password,
        );
        expect(loggedIn.status).toBe(200);
        adminTokens.set(school, loggedIn.body.data.accessToken);
        expect(
          (
            await call(school, 'PUT', `/users/${second.id}/role`, {
              role: 'user',
            })
          ).status,
        ).toBe(200);
      }
    });

    it('khóa user: đăng nhập bị từ chối, token cũ và refresh cũ mất hiệu lực; mở khóa dùng lại được', async () => {
      const victim = await createUserToken(api(), 'victim@x.com', 'user');
      const victimLogin = await login(api(), 'victim@x.com', victim.password);
      const refreshToken = victimLogin.body.data.refreshToken;

      const locked = await call(api(), 'PUT', `/users/${victim.id}/status`, {
        active: false,
      });
      expect(locked.status).toBe(200);
      expect(locked.body.data.active).toBe(false);

      const denied = await login(api(), 'victim@x.com', victim.password);
      expect(denied.status).toBe(403);
      expect(
        (await callAs(api(), victim.token)('GET', '/students')).status,
      ).toBe(401);
      expect(
        (await callAs(api(), null)('POST', '/auth/refresh', { refreshToken }))
          .status,
      ).toBe(401);

      await call(api(), 'PUT', `/users/${victim.id}/status`, { active: true });
      expect((await login(api(), 'victim@x.com', victim.password)).status).toBe(
        200,
      );
    });

    it('refresh xoay vòng: token cũ dùng lại bị từ chối; logout thu hồi', async () => {
      const first = (await login(api(), 'viewer@x.com', viewer.password)).body
        .data;
      const rotated = await callAs(api(), null)('POST', '/auth/refresh', {
        refreshToken: first.refreshToken,
      });
      expect(rotated.status).toBe(200);
      expect(rotated.body.data.refreshToken).not.toBe(first.refreshToken);
      expect(rotated.body.data.user.email).toBe('viewer@x.com');
      expect(
        (
          await callAs(api(), null)('POST', '/auth/refresh', {
            refreshToken: first.refreshToken,
          })
        ).status,
      ).toBe(401);
      expect(
        (
          await callAs(api(), null)('POST', '/auth/refresh', {
            refreshToken: 'rac',
          })
        ).status,
      ).toBe(401);

      const asViewer = callAs(api(), rotated.body.data.accessToken);
      expect((await asViewer('GET', '/auth/me')).status).toBe(200);
      expect(
        (
          await asViewer('POST', '/auth/logout', {
            refreshToken: rotated.body.data.refreshToken,
          })
        ).status,
      ).toBe(204);
      expect(
        (
          await callAs(api(), null)('POST', '/auth/refresh', {
            refreshToken: rotated.body.data.refreshToken,
          })
        ).status,
      ).toBe(401);
    });

    it('hai lần làm mới đồng thời chỉ đổi được một token', async () => {
      const first = (await login(api(), 'viewer@x.com', viewer.password)).body
        .data;
      const refresh = () =>
        callAs(api(), null)('POST', '/auth/refresh', {
          refreshToken: first.refreshToken,
        });
      const results = await Promise.all([refresh(), refresh()]);
      expect(
        results.map((result) => result.status).sort((a, b) => a - b),
      ).toEqual([200, 401]);
      const winner = results.find((result) => result.status === 200)!;
      expect(winner.body.data.refreshToken).not.toBe(first.refreshToken);
      expect((await refresh()).status).toBe(401);
    });

    it('đổi mật khẩu khác giá trị cũ và thu hồi token truy cập lẫn token làm mới cũ', async () => {
      const user = await createUserToken(api(), 'session@x.com', 'user');
      const previous = (await login(api(), 'session@x.com', user.password)).body
        .data;
      const as = callAs(api(), previous.accessToken);
      const same = await as('POST', '/auth/change-password', {
        currentPassword: user.password,
        newPassword: user.password,
      });
      expect(same.status).toBe(422);
      expect(same.body.error.details[0].path).toBe('newPassword');
      const changed = await as('POST', '/auth/change-password', {
        currentPassword: user.password,
        newPassword: 'new-password-1',
      });
      expect(changed.status).toBe(204);
      expect((await as('GET', '/auth/me')).status).toBe(401);
      expect(
        (
          await callAs(api(), null)('POST', '/auth/refresh', {
            refreshToken: previous.refreshToken,
          })
        ).status,
      ).toBe(401);
      expect(
        (await login(api(), 'session@x.com', 'new-password-1')).status,
      ).toBe(200);
    });

    it('đổi mật khẩu: sai mật khẩu hiện tại 422, đúng thì đăng nhập bằng mật khẩu mới', async () => {
      const user = await createUserToken(api(), 'change@x.com', 'user');
      const as = callAs(api(), user.token);
      const wrong = await as('POST', '/auth/change-password', {
        currentPassword: 'sai',
        newPassword: 'Moi-Passw0rd',
      });
      expect(wrong.status).toBe(422);
      expect(wrong.body.error.details[0].path).toBe('currentPassword');
      expect(
        (
          await as('POST', '/auth/change-password', {
            currentPassword: user.password,
            newPassword: 'ngan',
          })
        ).status,
      ).toBe(422);
      expect(
        (
          await as('POST', '/auth/change-password', {
            currentPassword: user.password,
            newPassword: 'Moi-Passw0rd',
          })
        ).status,
      ).toBe(204);
      expect((await login(api(), 'change@x.com', user.password)).status).toBe(
        401,
      );
      expect((await login(api(), 'change@x.com', 'Moi-Passw0rd')).status).toBe(
        200,
      );
    });

    it('seed idempotent: chạy lại không ghi đè mật khẩu admin', () => {
      run(backend('school'), 'node', ['dist/seed.js'], {
        ...envs.school,
        ADMIN_PASSWORD: 'Mat-khau-khac-1',
      });
    });

    it('seed không đổi mật khẩu admin đã có', async () => {
      expect(
        (await login(api(), TEST_ADMIN.email, 'Mat-khau-khac-1')).status,
      ).toBe(401);
      expect(
        (await login(api(), TEST_ADMIN.email, TEST_ADMIN.password)).status,
      ).toBe(200);
    });

    it('rate limit đăng nhập chặt hơn giới hạn chung (429 kèm Retry-After)', async () => {
      const strict = await startServer(backend('school'), {
        ...envs.school,
        LOGIN_RATE_LIMIT_PER_MIN: '3',
      });
      try {
        const statuses: number[] = [];
        let last: Awaited<ReturnType<typeof login>> | undefined;
        for (let i = 0; i < 4; i += 1) {
          last = await login(strict.base, TEST_ADMIN.email, 'sai-mat-khau');
          statuses.push(last.status);
        }
        expect(statuses).toEqual([401, 401, 401, 429]);
        expect(last?.headers.get('retry-after')).toBeTruthy();
        expect((await call(strict.base, 'GET', '/health')).status).toBe(200);
      } finally {
        await strict.stop();
      }
    });
  });

  describe('inventory: tự đăng ký, thứ bậc role và ownerOnly', () => {
    const api = () => servers.inventory.base;

    it('từ chối tự đăng ký kèm quyền admin, mật khẩu quá số byte và email quá dài', async () => {
      const post = callAs(api(), null);
      for (const body of [
        { email: 'forged@x.com', password: 'Passw0rd-user', role: 'admin' },
        { email: 'long-pass@x.com', password: '😀'.repeat(19) },
        { email: `${'a'.repeat(251)}@x.com`, password: 'Passw0rd-user' },
      ]) {
        expect((await post('POST', '/auth/register', body)).status).toBe(422);
      }
      const valid = await post('POST', '/auth/register', {
        email: '  Unicode@X.COM ',
        password: '😀'.repeat(18),
      });
      expect(valid.status).toBe(201);
      expect(valid.body.data.user).toMatchObject({
        email: 'unicode@x.com',
        role: 'user',
      });
    });

    it('register tạo user role user và trả token; email trùng 409', async () => {
      const body = { email: 'Self@x.com', password: 'Passw0rd-user' };
      const created = await callAs(api(), null)('POST', '/auth/register', body);
      expect(created.status).toBe(201);
      expect(created.body.data.user).toMatchObject({
        email: 'self@x.com',
        role: 'user',
      });
      expect(created.body.data.accessToken).toBeTruthy();
      expect(
        (await callAs(api(), null)('POST', '/auth/register', body)).status,
      ).toBe(409);
    });

    it('thứ bậc admin > manager > user: admin gán manager được, manager không vào /users', async () => {
      const manager = await createUserToken(api(), 'boss@x.com', 'manager');
      const asManager = callAs(api(), manager.token);
      expect((await asManager('GET', '/users')).status).toBe(403);
      const product = await asManager('POST', '/products', {
        name: 'Bàn',
        sku: 'B-1',
        price: 5,
      });
      expect(product.status).toBe(201);
      expect(
        (await asManager('DELETE', `/products/${product.body.data.id}`)).status,
      ).toBe(403);
      const target = await createUserToken(api(), 'low@x.com', 'user');
      expect(
        (
          await call(api(), 'PUT', `/users/${target.id}/role`, {
            role: 'manager',
          })
        ).status,
      ).toBe(200);
      expect(
        (await call(api(), 'PUT', `/users/${target.id}/role`, { role: 'user' }))
          .status,
      ).toBe(200);
    });

    it('ownerOnly: user chỉ thấy và sửa bản ghi của mình, người khác nhận 404, admin thấy hết', async () => {
      const a = await createUserToken(api(), 'owner-a@x.com', 'user');
      const b = await createUserToken(api(), 'owner-b@x.com', 'manager');
      const asA = callAs(api(), a.token);
      const asB = callAs(api(), b.token);

      const mine = await asA('POST', '/suppliers', { companyName: 'Của A' });
      expect(mine.status).toBe(201);
      expect(mine.body.data.ownerId).toBe(a.id);
      const id = mine.body.data.id;
      await asB('POST', '/suppliers', { companyName: 'Của B' });

      const listA = await asA('GET', '/suppliers');
      expect(listA.body.data.map((s: Json) => s.companyName)).toEqual([
        'Của A',
      ]);
      expect(listA.body.meta.total).toBe(1);
      const listB = await asB('GET', '/suppliers');
      expect(listB.body.data.map((s: Json) => s.companyName)).toEqual([
        'Của B',
      ]);

      // stats và filter cũng bị giới hạn theo chủ sở hữu
      const countFor = async (as: typeof asA, query: string) =>
        (await as('GET', `/suppliers/stats?metric=count${query}`)).body.data
          .value;
      expect(await countFor(asA, '')).toBe(1);
      expect(await countFor(asB, '&filter[active]=true')).toBe(1);
      expect(await countFor(asB, '&filter[active]=false')).toBe(0);
      expect(
        (await asA('GET', '/suppliers?filter[companyName]=của b')).body.data,
      ).toEqual([]);

      for (const [method, body] of [
        ['GET'],
        ['PUT', { companyName: 'Chiếm' }],
        ['DELETE'],
      ] as const) {
        const res = await asB(method, `/suppliers/${id}`, body);
        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');
      }
      expect((await asA('GET', `/suppliers/${id}`)).status).toBe(200);
      expect(
        (await asA('PUT', `/suppliers/${id}`, { companyName: 'A đổi tên' }))
          .body.data.ownerId,
      ).toBe(a.id);

      const all = await call(api(), 'GET', '/suppliers');
      const names = all.body.data.map((s: Json) => s.companyName);
      expect(names).toEqual(expect.arrayContaining(['A đổi tên', 'Của B']));
      expect((await call(api(), 'GET', `/suppliers/${id}`)).status).toBe(200);
      expect((await call(api(), 'DELETE', `/suppliers/${id}`)).status).toBe(
        204,
      );
    });
  });

  describe('shop: quan hệ Order.customer -> Customer', () => {
    const api = () => servers.shop.base;
    let customerId: string;
    let orderId: string;

    it('tạo Order với customerId hợp lệ: 201, có customer.label và không lộ khóa ngoại thừa', async () => {
      const customer = await call(api(), 'POST', '/customers', {
        name: 'Nguyễn Văn A',
        email: 'a@x.com',
      });
      expect(customer.status).toBe(201);
      customerId = customer.body.data.id;
      const order = await call(api(), 'POST', '/orders', {
        code: 'DH-1',
        customerId,
        total: 150000,
      });
      expect(order.status).toBe(201);
      expect(order.body.data).toMatchObject({
        code: 'DH-1',
        customerId,
        customer: { id: customerId, label: 'Nguyễn Văn A' },
        status: 'new',
      });
      orderId = order.body.data.id;
    });

    it('list và get trả customer {id, label}; sort và q vẫn chạy', async () => {
      await call(api(), 'POST', '/orders', {
        code: 'DH-2',
        customerId,
        total: 10,
      });
      const list = await call(api(), 'GET', '/orders?sort=total:asc&q=dh');
      expect(list.status).toBe(200);
      expect(list.body.data.map((o: Json) => o.code)).toEqual(['DH-2', 'DH-1']);
      expect(list.body.data[0].customer).toEqual({
        id: customerId,
        label: 'Nguyễn Văn A',
      });
      const one = await call(api(), 'GET', `/orders/${orderId}`);
      expect(one.body.data.customer.label).toBe('Nguyễn Văn A');
      expect(
        (await call(api(), 'GET', '/orders?sort=customerId:asc')).status,
      ).toBe(200);
    });

    it('customerId sai: 422 với details.path = customerId (tạo và sửa); thiếu thì 422', async () => {
      const bad = await call(api(), 'POST', '/orders', {
        code: 'DH-3',
        customerId: 'khong-co',
        total: 1,
      });
      expect(bad.status).toBe(422);
      expect(bad.body.error.code).toBe('VALIDATION_ERROR');
      expect(bad.body.error.details[0].path).toBe('customerId');
      const badUpdate = await call(api(), 'PUT', `/orders/${orderId}`, {
        code: 'DH-1',
        customerId: 'khong-co',
        total: 1,
      });
      expect(badUpdate.status).toBe(422);
      const missing = await call(api(), 'POST', '/orders', {
        code: 'DH-4',
        total: 1,
      });
      expect(missing.status).toBe(422);
      expect(missing.body.error.details[0].path).toBe('customerId');
    });

    it('bộ lọc cột: string chứa, enum/ref bằng, khoảng số, kết hợp với q và phân trang', async () => {
      const other = await call(api(), 'POST', '/customers', {
        name: 'Trần Thị B',
      });
      const otherId = other.body.data.id;
      await call(api(), 'POST', '/orders', {
        code: 'DH-5',
        customerId: otherId,
        total: 500,
        status: 'paid',
      });
      await call(api(), 'POST', '/orders', {
        code: 'DH-6',
        customerId: otherId,
        total: 90,
        status: 'shipped',
      });
      const codes = async (query: string) => {
        const res = await call(api(), 'GET', `/orders?sort=total:asc&${query}`);
        expect(res.status).toBe(200);
        return res.body.data.map((o: Json) => o.code);
      };
      expect(await codes('filter[status]=paid')).toEqual(['DH-5']);
      expect(await codes('filter[code]=h-1')).toEqual(['DH-1']);
      expect(await codes(`filter[customerId]=${otherId}`)).toEqual([
        'DH-6',
        'DH-5',
      ]);
      expect(
        await codes('filter[total][gte]=90&filter[total][lte]=150000'),
      ).toEqual(['DH-6', 'DH-5', 'DH-1']);
      expect(await codes('filter[total]=10')).toEqual(['DH-2']);
      expect(
        await codes(`filter[customerId]=${otherId}&filter[total][gte]=100`),
      ).toEqual(['DH-5']);
      expect(await codes('filter[status]=new&q=dh-2')).toEqual(['DH-2']);
      expect(await codes('filter[createdAt][gte]=2000-01-01')).toHaveLength(4);
      expect(await codes('filter[createdAt][gte]=2999-01-01')).toEqual([]);
      const paged = await call(
        api(),
        'GET',
        '/orders?filter[status]=new&page=2&pageSize=1&sort=total:asc',
      );
      expect(paged.body.meta).toEqual({ page: 2, pageSize: 1, total: 2 });
      expect(paged.body.data.map((o: Json) => o.code)).toEqual(['DH-1']);
    });

    it('bộ lọc cột: field lạ 400, giá trị sai kiểu 422', async () => {
      const unknown = await call(api(), 'GET', '/orders?filter[nope]=1');
      expect(unknown.status).toBe(400);
      expect(unknown.body.error.code).toBe('BAD_REQUEST');
      // không lọc được theo tên quan hệ, chỉ theo <tên>Id
      expect(
        (await call(api(), 'GET', '/orders?filter[customer]=x')).status,
      ).toBe(400);
      for (const query of [
        'filter[total]=abc',
        'filter[status]=bogus',
        'filter[createdAt]=hom-qua',
        'filter[total][gte]=x',
        'filter[status][gte]=new',
        'filter[code]=',
      ]) {
        const res = await call(api(), 'GET', `/orders?${query}`);
        expect([query, res.status]).toEqual([query, 422]);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
      }
      expect(
        (await call(api(), 'GET', '/orders?filter[total][eq]=1')).status,
      ).toBe(400);
      expect((await call(api(), 'GET', '/orders?filter=oops')).status).toBe(
        400,
      );
    });

    it('không coi %, _ là wildcard và từ chối tham số lọc lồng hoặc trùng', async () => {
      const customer = await call(api(), 'POST', '/customers', {
        name: 'Cửa hàng 100%_A',
      });
      expect(customer.status).toBe(201);
      for (const query of ['q=%25_', 'filter[name]=%25_']) {
        const result = await call(api(), 'GET', `/customers?${query}`);
        expect(result.status).toBe(200);
        expect(result.body.data.map((row: Json) => row.name)).toEqual([
          'Cửa hàng 100%_A',
        ]);
      }
      for (const query of [
        'filter[__proto__]=1',
        'filter[name][gte][x]=1',
        'page=1&page=2',
      ]) {
        expect((await call(api(), 'GET', `/customers?${query}`)).status).toBe(
          400,
        );
      }
      const bad = await call(api(), 'POST', '/orders', {
        code: 'Không lưu',
        total: 1,
        customerId: '59c005fa-d099-43b7-b102-303d33b9fdd6',
      });
      expect(bad.status).toBe(422);
      expect(bad.body.error.details[0].path).toBe('customerId');
    });

    it('stats: count, sum, avg, min, max, có filter', async () => {
      const value = async (query: string) => {
        const res = await call(api(), 'GET', `/orders/stats?${query}`);
        expect(res.status).toBe(200);
        return res.body.data.value;
      };
      expect(await value('metric=count')).toBe(4);
      expect(await value('metric=sum&field=total')).toBe(150600);
      expect(await value('metric=avg&field=total')).toBe(37650);
      expect(await value('metric=min&field=total')).toBe(10);
      expect(await value('metric=max&field=total')).toBe(150000);
      expect(await value('metric=count&filter[status]=new')).toBe(2);
      expect(await value('metric=sum&field=total&filter[status]=new')).toBe(
        150010,
      );
      // không có bản ghi khớp: count và sum là 0, các metric còn lại null
      expect(
        await value('metric=count&filter[status]=paid&filter[total]=1'),
      ).toBe(0);
      expect(await value('metric=sum&field=total&filter[total]=1')).toBe(0);
      expect(await value('metric=avg&field=total&filter[total]=1')).toBeNull();
      expect(await value('metric=max&field=total&filter[total]=1')).toBeNull();
    });

    it('stats: tham số sai 422, field lọc lạ 400, cần quyền Read', async () => {
      for (const query of [
        '',
        'metric=median',
        'metric=sum',
        'metric=sum&field=code',
        'metric=sum&field=nope',
      ]) {
        const res = await call(api(), 'GET', `/orders/stats?${query}`);
        expect([query, res.status]).toEqual([query, 422]);
      }
      expect(
        (await call(api(), 'GET', '/orders/stats?metric=count&filter[x]=1'))
          .status,
      ).toBe(400);
      expect(
        (await callAs(api(), null)('GET', '/orders/stats?metric=count')).status,
      ).toBe(401);
      // đường dẫn /stats không bị nuốt bởi /:id
      expect(
        (await call(api(), 'GET', '/orders/stats?metric=count')).status,
      ).toBe(200);
    });

    it('xóa Customer còn được tham chiếu: 409; xóa hết Order rồi xóa Customer: 204', async () => {
      const blocked = await call(api(), 'DELETE', `/customers/${customerId}`);
      expect(blocked.status).toBe(409);
      expect(blocked.body.error.code).toBe('CONFLICT');
      const orders = await call(api(), 'GET', '/orders');
      for (const order of orders.body.data) {
        expect(
          (await call(api(), 'DELETE', `/orders/${order.id}`)).status,
        ).toBe(204);
      }
      expect(
        (await call(api(), 'DELETE', `/customers/${customerId}`)).status,
      ).toBe(204);
    });
  });
});
