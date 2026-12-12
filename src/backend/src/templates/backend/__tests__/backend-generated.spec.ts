import { parse as parseEnv } from 'dotenv';
import { posix } from 'node:path';
import { compileFunction } from 'node:vm';
import ts from 'typescript';
import { z } from 'zod';
import { inventorySample, shopSample } from '@codeflow/schema';
import { generate } from '../../../generator/pipeline';
import { PLACEHOLDER_DEPLOY } from '../../../generator/types';

const uuid = '59c005fa-d099-43b7-b102-303d33b9fdd6';

/** Chạy đúng module đã render, dùng DB giả để test không cần cài app hay Docker. */
async function render(sample: unknown, stubs: Record<string, unknown> = {}) {
  const files = new Map(
    (await generate(sample)).map(({ path, content }) => [path, content]),
  );
  const cache = new Map<string, { exports: unknown }>();
  function load(path: string): unknown {
    if (Object.hasOwn(stubs, path)) return stubs[path];
    const existing = cache.get(path);
    if (existing) return existing.exports;
    const source = files.get(path);
    if (!source) throw new Error(`Không tìm thấy ${path}`);
    const module = { exports: {} };
    cache.set(path, module);
    const js = ts.transpileModule(source, {
      compilerOptions: {
        esModuleInterop: true,
        module: ts.ModuleKind.CommonJS,
      },
      reportDiagnostics: true,
    });
    expect(js.diagnostics).toEqual([]);
    const importModule = (request: string) => {
      if (!request.startsWith('.'))
        return Object.hasOwn(stubs, request)
          ? stubs[request]
          : (require(request) as unknown);
      const normalized = posix.normalize(
        posix.join(posix.dirname(path), request),
      );
      return load(
        files.has(`${normalized}/index.ts`)
          ? `${normalized}/index.ts`
          : `${normalized}.ts`,
      );
    };
    compileFunction(js.outputText, ['require', 'module', 'exports', 'console'])(
      importModule,
      module,
      module.exports,
      console,
    );
    return module.exports;
  }
  return { load, files };
}

class KnownError extends Error {
  meta?: unknown;
  constructor(readonly code: string) {
    super('Nội dung lỗi riêng của DB');
  }
}

const clientPath = 'backend/src/generated/prisma/client.ts';
const prismaPath = 'backend/src/lib/prisma.ts';
const actor = { id: uuid, email: 'user@example.com', role: 'user' };
const prismaStub = (prisma: object) => ({
  [clientPath]: { Prisma: { PrismaClientKnownRequestError: KnownError } },
  [prismaPath]: { prisma },
});

let inventory: Awaited<ReturnType<typeof render>>;

beforeAll(async () => {
  inventory = await render(inventorySample, prismaStub({}));
});

describe('kiểm tra dữ liệu app sinh ra', () => {
  it('nhận Unicode, ngày nhuận, số và mặc định đúng kiểu, bỏ khóa do máy chủ quản lý', () => {
    const { productInputSchema: schema } = inventory.load(
      'backend/src/modules/product/product.schema.ts',
    ) as Record<string, z.ZodType>;
    expect(
      schema.parse({
        name: 'Điện thoại 📱',
        sku: 'M-1',
        price: 15,
        releasedAt: '2024-02-29',
        ownerId: uuid,
        id: uuid,
      }),
    ).toMatchObject({
      name: 'Điện thoại 📱',
      price: 15,
      releasedAt: new Date('2024-02-29'),
      inStock: true,
    });
    expect(
      schema.parse({
        name: 'A',
        sku: 'M-1',
        price: 15,
        ownerId: uuid,
        id: uuid,
      }),
    ).not.toHaveProperty('ownerId');
    expect(
      schema.parse({
        name: 'A',
        sku: 'M-1',
        price: 15,
        createdAt: '2024-02-29',
        id: uuid,
      }),
    ).not.toHaveProperty('id');
  });

  it('từ chối kiểu sai, NUL, Unicode lỗi, chuỗi quá dài và ngày ngoài lịch', () => {
    const { productInputSchema: schema } = inventory.load(
      'backend/src/modules/product/product.schema.ts',
    ) as Record<string, z.ZodType>;
    const base = { name: 'A', sku: 'M-1', price: 15 };
    for (const patch of [
      { name: 'a'.repeat(256) },
      { description: 'a'.repeat(65_536) },
      { name: '\0' },
      { name: '   ' },
      { name: 'dòng\nđơn' },
      { description: 'Văn bản\x07' },
      { name: '\uD800' },
      { price: '15' },
      { price: Infinity },
      { inStock: 'true' },
      { category: 'lạ' },
      { releasedAt: '2023-02-29' },
      { releasedAt: '0999-01-01' },
      { releasedAt: '2024-02-29T00:00:00Z' },
    ]) {
      expect(schema.safeParse({ ...base, ...patch }).success).toBe(false);
    }
    expect(
      schema.safeParse({
        ...base,
        name: 'x'.repeat(255),
        description: 'x'.repeat(65_531) + '\r\n\ta',
      }).success,
    ).toBe(true);
  });

  it('bắt buộc mã tham chiếu là UUID và trả lỗi khi bản ghi đích không tồn tại', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const shop = await render(
      shopSample,
      prismaStub({ customer: { findFirst } }),
    );
    const { orderInputSchema: schema } = shop.load(
      'backend/src/modules/order/order.schema.ts',
    ) as Record<string, z.ZodType>;
    const { createOrder } = shop.load(
      'backend/src/modules/order/order.service.ts',
    ) as {
      createOrder: (input: unknown, user: typeof actor) => Promise<unknown>;
    };
    expect(
      schema.safeParse({ code: 'X', total: 1, customerId: 'khong-co' }).success,
    ).toBe(false);
    const valid = schema.parse({
      code: 'X',
      total: 1,
      customerId: uuid,
      customer: { connect: { id: uuid } },
    });
    expect(valid).not.toHaveProperty('customer');
    await expect(
      createOrder(valid, { ...actor, role: 'admin' }),
    ).rejects.toMatchObject({
      status: 422,
      details: [{ path: 'customerId' }],
    });
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: uuid },
      select: { id: true },
    });
  });

  it('giấu nhãn và từ chối liên kết khi thiếu quyền đọc bản ghi đích', async () => {
    const findFirst = jest.fn();
    const shop = await render(
      {
        ...shopSample,
        permissions: {
          ...shopSample.permissions,
          Customer: { admin: 'CRUD' },
          Order: { admin: 'CRUD', user: 'CR' },
        },
      },
      prismaStub({
        customer: { findFirst },
        order: {
          findFirst: jest.fn().mockResolvedValue({
            id: uuid,
            customerId: uuid,
            customer: { id: uuid, name: 'Nhãn riêng' },
          }),
        },
      }),
    );
    const { getOrder, createOrder } = shop.load(
      'backend/src/modules/order/order.service.ts',
    ) as {
      getOrder: (id: string, user: typeof actor) => Promise<unknown>;
      createOrder: (input: unknown, user: typeof actor) => Promise<unknown>;
    };
    await expect(getOrder(uuid, actor)).resolves.toMatchObject({
      customer: null,
    });
    await expect(
      getOrder(uuid, { ...actor, role: 'admin' }),
    ).resolves.toMatchObject({ customer: { label: 'Nhãn riêng' } });
    await expect(getOrder('sai', actor)).rejects.toMatchObject({ status: 404 });
    await expect(
      createOrder({ customerId: uuid }, actor),
    ).rejects.toMatchObject({ status: 422 });
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('gắn chủ sở hữu trực tiếp vào điều kiện sửa và xóa', async () => {
    const update = jest.fn().mockResolvedValue({ id: uuid, ownerId: uuid });
    const remove = jest.fn().mockResolvedValue({ id: uuid });
    const rendered = await render(
      inventorySample,
      prismaStub({ supplier: { update, delete: remove } }),
    );
    const { updateSupplier, deleteSupplier } = rendered.load(
      'backend/src/modules/supplier/supplier.service.ts',
    ) as {
      updateSupplier: (
        id: string,
        body: object,
        user: typeof actor,
      ) => Promise<unknown>;
      deleteSupplier: (id: string, user: typeof actor) => Promise<void>;
    };
    await updateSupplier(uuid, { companyName: 'Công ty' }, actor);
    await deleteSupplier(uuid, actor);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: uuid, ownerId: uuid } }),
    );
    expect(remove).toHaveBeenCalledWith({ where: { id: uuid, ownerId: uuid } });
  });
});

describe('phân trang, tìm kiếm và thống kê app sinh ra', () => {
  const query = () =>
    inventory.load('backend/src/lib/query.ts') as {
      parseQueryString: (raw: string | null | undefined) => Record<string, unknown>;
      parseListQuery: (
        raw: unknown,
        users?: boolean,
      ) => { page: number; pageSize: number; filter?: unknown };
      parseSort: (raw: string | undefined, allowed: string[]) => unknown;
    };
  const filters = () =>
    inventory.load('backend/src/lib/filter.ts') as {
      buildFilter: (
        raw: unknown,
        specs: Record<string, { kind: string; options?: string[] }>,
      ) => unknown;
      assertStatsKeys: (query: object, grouped?: boolean) => void;
      parseStatsQuery: (query: object, fields: string[]) => unknown;
      parseGroupQuery: (
        query: object,
        groups: string[],
        fields: string[],
      ) => unknown;
    };

  it('nhận phân trang đúng, chặn cột sắp xếp trùng và thêm id để ổn định thứ tự', () => {
    const { parseQueryString, parseListQuery, parseSort } = query();
    expect(parseListQuery(parseQueryString('page=10000&pageSize=100'))).toEqual(
      { page: 10_000, pageSize: 100 },
    );
    // Express 5 truyền null khi URL không có query: trước đây làm GET danh sách trả 500
    expect(parseListQuery(parseQueryString(null))).toEqual(
      parseListQuery(parseQueryString('')),
    );
    expect(parseListQuery(parseQueryString(undefined))).toEqual(
      parseListQuery(parseQueryString('')),
    );
    expect(parseListQuery(parseQueryString(''))).toEqual({
      page: 1,
      pageSize: 10,
    });
    expect(parseSort('name:desc', ['name'])).toEqual([
      { name: 'desc' },
      { id: 'asc' },
    ]);
    for (const raw of [
      'page=-1',
      'page=1e2',
      'page=10001',
      'page=0',
      'page=1%0a',
      'pageSize=101',
      'pageSize=abc',
      'q=%00',
      `q=${'a'.repeat(256)}`,
      `sort=${'x'.repeat(201)}`,
    ]) {
      expect(() => parseListQuery(parseQueryString(raw))).toThrow();
    }
    for (const invalid of [
      'name:asc:desc',
      'name:asc,name:desc',
      'name:side',
      'id:asc',
    ]) {
      expect(() => parseSort(invalid, ['name'])).toThrow();
    }
    expect(() => parseListQuery(parseQueryString('sort=name'), true)).toThrow();
  });

  it('chặn mảng, tham số trùng, khóa nguyên mẫu, bộ lọc lồng sâu và truy vấn quá lớn', () => {
    const { parseQueryString } = query();
    for (const raw of [
      'page=1&page=2',
      'page[]=1',
      'filter[__proto__]=abc',
      'filter[constructor]=abc',
      'filter[price][gte][bad]=5',
      'filter[price][]=5',
      'filter[price]=1&filter[price][gte]=2',
      'filter=1&filter[price][gte]=2',
      'filter[price][gte]=2&filter=1',
      'q=%FF',
      `q=${'x'.repeat(8192)}`,
      Array.from({ length: 101 }, (_, index) => `x${index}=1`).join('&'),
    ]) {
      expect(() => parseQueryString(raw)).toThrow();
    }
    expect(
      parseQueryString('filter%5Bprice%5D%5Bgte%5D=1&filter[price][lte]=5'),
    ).toMatchObject({
      filter: { price: { gte: '1', lte: '5' } },
    });
  });

  it('lọc đúng kiểu, chặn giá trị lạ và tìm literal %, _ và dấu gạch chéo ngược', () => {
    const { buildFilter } = filters();
    const specs = {
      price: { kind: 'number' },
      date: { kind: 'date' },
      code: { kind: 'string' },
      active: { kind: 'boolean' },
      status: { kind: 'enum', options: ['new'] },
      refId: { kind: 'ref' },
    };
    expect(
      buildFilter(
        {
          price: { gte: '1e2', lte: '101' },
          date: '2024-02-29',
          active: 'false',
          status: 'new',
          refId: uuid,
          code: '%_\\',
        },
        specs,
      ),
    ).toEqual({
      price: { gte: 100, lte: 101 },
      date: { equals: new Date('2024-02-29') },
      active: { equals: false },
      status: { equals: 'new' },
      refId: { equals: uuid },
      code: { contains: '\\%\\_\\\\', mode: 'insensitive' },
    });
    for (const raw of [
      [],
      { date: '2023-02-29' },
      { price: '0xff' },
      { price: '1e999' },
      { price: { lte: '1', gte: '2' } },
      { price: { eq: '1' } },
      { price: {} },
      { active: '1' },
      { refId: 'sai' },
      { status: 'lạ' },
      { unknown: 'a' },
      { code: ['a'] },
      { code: 'x\0' },
      { code: 'x'.repeat(256) },
    ]) {
      expect(() => buildFilter(raw, specs)).toThrow();
    }
  });

  it('chỉ nhận loại thống kê, trường số và cột gom nhóm hợp lệ', () => {
    const { assertStatsKeys, parseStatsQuery, parseGroupQuery } = filters();
    expect(
      parseStatsQuery({ metric: 'sum', field: 'price' }, ['price']),
    ).toEqual({ metric: 'sum', field: 'price' });
    expect(parseGroupQuery({ by: 'active' }, ['active'], ['price'])).toEqual({
      by: 'active',
      metric: 'count',
    });
    expect(() => assertStatsKeys({ metric: 'count', page: 2 })).toThrow();
    expect(() =>
      parseStatsQuery({ metric: 'avg', field: 'name' }, ['price']),
    ).toThrow();
    expect(() =>
      parseStatsQuery({ metric: 'count', field: 'name' }, ['price']),
    ).toThrow();
    expect(() => parseStatsQuery({ metric: 'median' }, ['price'])).toThrow();
    expect(() =>
      parseGroupQuery({ by: 'price' }, ['active'], ['price']),
    ).toThrow();
  });
});

describe('xác thực và triển khai app sinh ra', () => {
  it('chuẩn hóa email, giới hạn byte bcrypt và chặn khóa tài khoản ngoài schema', () => {
    const auth = inventory.load(
      'backend/src/modules/auth/auth.schema.ts',
    ) as Record<string, z.ZodType>;
    const users = inventory.load(
      'backend/src/modules/users/users.schema.ts',
    ) as Record<string, z.ZodType>;
    const good = { email: '  ADMIN@EXAMPLE.COM ', password: '😀'.repeat(18) };
    expect(auth.registerSchema.parse(good)).toMatchObject({
      email: 'admin@example.com',
    });
    expect(auth.passwordSchema.safeParse('😀😀').success).toBe(true);
    for (const password of [
      '😀',
      '😀'.repeat(19),
      'Mat-khau\0abc',
      'Mat-khau\uD800',
    ]) {
      expect(auth.passwordSchema.safeParse(password).success).toBe(false);
    }
    expect(
      auth.emailSchema.safeParse(`${'a'.repeat(244)}@example.com`).success,
    ).toBe(false);
    expect(
      auth.registerSchema.safeParse({ ...good, role: 'admin' }).success,
    ).toBe(false);
    expect(
      users.createUserSchema.safeParse({ ...good, role: 'manager' }).success,
    ).toBe(true);
    expect(
      users.createUserSchema.safeParse({ ...good, role: 'constructor' })
        .success,
    ).toBe(false);
    expect(
      users.setStatusSchema.safeParse({ active: false, passwordHash: 'giả' })
        .success,
    ).toBe(false);
    expect(auth.refreshTokenSchema.safeParse('a'.repeat(43)).success).toBe(
      true,
    );
    expect(auth.refreshTokenSchema.safeParse('a'.repeat(44)).success).toBe(
      false,
    );
  });

  it('giữ nguyên khoảng trắng, $, nháy kép, backtick, # và Unicode trong mật khẩu seed', async () => {
    const password = '  Mật khẩu "$#`"  ';
    const files = await generate(shopSample, {
      deploy: {
        ...PLACEHOLDER_DEPLOY,
        admin: { email: 'Admin@Example.com', password },
      },
    });
    const root = files.find((file) => file.path === '.env.example')!;
    expect(parseEnv(root.content)).toMatchObject({
      ADMIN_EMAIL: 'admin@example.com',
      ADMIN_PASSWORD: password,
    });
    expect(
      files
        .filter((file) => file !== root)
        .every((file) => !file.content.includes(password)),
    ).toBe(true);
  });

  it('từ chối thông tin seed làm hỏng .env hoặc vượt giới hạn bcrypt trước khi sinh zip', async () => {
    for (const password of [
      "mat'khau",
      'Mat-khau\\r',
      'Mat-khau\r\n',
      '😀'.repeat(19),
    ]) {
      await expect(
        generate(shopSample, {
          deploy: {
            ...PLACEHOLDER_DEPLOY,
            admin: { email: 'admin@example.com', password },
          },
        }),
      ).rejects.toMatchObject({
        issues: [{ path: 'adminPassword', code: 'INVALID' }],
      });
    }
  });
});

describe('bảo mật yêu cầu và hook app sinh ra', () => {
  it('xác thực chỉ từ Bearer, kiểm tra hạn và phiên, nạp vai trò hiện tại từ DB', async () => {
    const verify = jest.fn();
    const user = { ...actor, role: 'manager', sessionVersion: 2, active: true };
    const findUnique = jest.fn().mockResolvedValue(user);
    const generated = await render(shopSample, {
      ...prismaStub({ user: { findUnique } }),
      jsonwebtoken: { verify },
      'backend/src/config/env.ts': { env: { JWT_SECRET: 'j'.repeat(32) } },
    });
    const { authenticate } = generated.load(
      'backend/src/middleware/auth.ts',
    ) as {
      authenticate: (
        req: { headers: { authorization?: string }; user?: typeof actor },
        res: unknown,
        next: () => void,
      ) => Promise<void>;
    };
    const req = { headers: { authorization: 'Bearer token' } };
    const next = jest.fn();
    const queryToken = { headers: {}, query: { token: 'token' } };
    await expect(authenticate(queryToken, {}, next)).rejects.toMatchObject({
      status: 401,
    });
    verify.mockReturnValue({ sub: uuid, version: 2 }); // Token thiếu exp.
    await expect(authenticate(req, {}, next)).rejects.toMatchObject({
      status: 401,
    });
    expect(findUnique).not.toHaveBeenCalled();
    verify.mockReturnValue({ sub: uuid, version: 1, exp: 999, role: 'admin' });
    await expect(authenticate(req, {}, next)).rejects.toMatchObject({
      status: 401,
    });
    verify.mockReturnValue({ sub: uuid, version: 2, exp: 999, role: 'admin' });
    await authenticate(req, {}, next);
    expect(req).toHaveProperty('user.role', 'manager');
    expect(next).toHaveBeenCalledTimes(1);
    expect(verify).toHaveBeenLastCalledWith('token', 'j'.repeat(32), {
      algorithms: ['HS256'],
    });
  });

  it('giữ chỗ cho các lần đăng nhập song song và giải phóng khi đăng nhập đúng', async () => {
    const sample = {
      ...inventorySample,
      middleware: {
        ...inventorySample.middleware,
        loginLockout: { enabled: true },
      },
    };
    const generated = await render(sample, {
      ...prismaStub({}),
      'backend/src/config/env.ts': {
        env: { LOCKOUT_MAX_ATTEMPTS: 2, LOCKOUT_MINUTES: 1 },
      },
    });
    const { beginAttempt } = generated.load(
      'backend/src/middleware/loginLockout.ts',
    ) as {
      beginAttempt: (key: string) => (outcome: 'success' | 'failure') => void;
    };
    const key = 'admin@example.com|127.0.0.1';
    const first = beginAttempt(key);
    const second = beginAttempt(key);
    expect(() => beginAttempt(key)).toThrow();
    first('failure');
    second('failure');
    expect(() => beginAttempt(key)).toThrow();
    const other = beginAttempt('admin@example.com|127.0.0.2');
    other('success');
    const retry = beginAttempt('admin@example.com|127.0.0.2');
    retry('success');
  });

  it('kiểm tra lại quản trị viên sau xung đột giao dịch và từ chối tự hạ quyền', async () => {
    const target = {
      id: '97487652-0d4b-4fc6-bebb-876d27258e1e',
      role: 'admin',
      active: true,
    };
    const user = {
      findFirst: jest
        .fn()
        .mockResolvedValueOnce({ id: uuid })
        .mockResolvedValueOnce(null)
        .mockResolvedValue({ id: uuid }),
      findUnique: jest.fn().mockResolvedValue(target),
      count: jest.fn().mockResolvedValue(2),
      update: jest
        .fn()
        .mockRejectedValueOnce(new KnownError('P2034'))
        .mockResolvedValue({ ...target, role: 'user' }),
    };
    const transaction = jest.fn(
      (work: (tx: { user: typeof user }) => Promise<unknown>) => work({ user }),
    );
    const generated = await render(inventorySample, {
      ...prismaStub({ $transaction: transaction }),
      'backend/src/modules/auth/auth.service.ts': { hashPassword: jest.fn() },
    });
    const { setUserRole } = generated.load(
      'backend/src/modules/users/users.service.ts',
    ) as {
      setUserRole: (
        admin: typeof actor,
        id: string,
        role: string,
      ) => Promise<unknown>;
    };
    const admin = { ...actor, role: 'admin' };
    await expect(setUserRole(admin, target.id, 'user')).rejects.toMatchObject({
      status: 403,
    });
    expect(transaction).toHaveBeenCalledTimes(2);
    expect(transaction).toHaveBeenLastCalledWith(expect.any(Function), {
      isolationLevel: 'Serializable',
    });
    expect(user.update).toHaveBeenCalledTimes(1);
    await expect(setUserRole(admin, admin.id, 'user')).rejects.toMatchObject({
      status: 403,
    });
    user.count.mockResolvedValueOnce(1);
    await expect(setUserRole(admin, target.id, 'user')).rejects.toMatchObject({
      status: 403,
    });
    await expect(setUserRole(admin, target.id, 'user')).resolves.toMatchObject({
      role: 'user',
    });
  });

  it('hook giữ phạm vi chủ sở hữu, gọi Prisma và chặn lỗi từ giao dịch riêng', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const transaction = jest.fn(
      (
        work: (tx: {
          supplier: { findMany: typeof findMany };
        }) => Promise<void>,
      ) => work({ supplier: { findMany } }),
    );
    const sample = structuredClone(inventorySample);
    sample.entities.find((entity) => entity.name === 'Product')!.hooks = {
      afterCreate: 'list-suppliers',
    };
    sample.workflows.push({
      id: 'list-suppliers',
      nodes: [
        {
          id: 'list',
          type: 'callApi',
          config: { op: 'list', entity: 'Supplier' },
        },
      ],
      edges: [],
    });
    const rendered = await render(
      sample,
      prismaStub({ $transaction: transaction }),
    );
    const { runHook } = rendered.load('backend/src/workflows/index.ts') as {
      runHook: (
        entity: string,
        event: string,
        record: object,
        user: typeof actor,
      ) => Promise<void>;
    };
    await runHook('Product', 'afterCreate', { id: uuid }, actor);
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
      maxWait: 2_000,
      timeout: 5_000,
    });
    expect(findMany).toHaveBeenCalledWith({
      where: { ownerId: actor.id },
      take: 1000,
    });
    const log = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    try {
      findMany.mockRejectedValueOnce(new Error('riêng tư'));
      await expect(
        runHook('Product', 'afterCreate', { id: uuid }, actor),
      ).resolves.toBeUndefined();
      expect(log).toHaveBeenCalledWith(
        'Hook thất bại',
        'Product',
        'afterCreate',
        uuid,
      );
    } finally {
      log.mockRestore();
    }
  });

  it('trả lỗi JSON chuẩn cho dữ liệu quá lớn, DB gián đoạn, trùng dữ liệu và lỗi nội bộ', () => {
    const { errorHandler } = inventory.load(
      'backend/src/middleware/errorHandler.ts',
    ) as {
      errorHandler: (
        error: unknown,
        req: unknown,
        res: unknown,
        next: () => void,
      ) => void;
    };
    const status = jest.fn().mockReturnThis();
    const json = jest.fn();
    const log = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    try {
      const unique = new KnownError('P2002');
      unique.meta = { target: ['email'] };
      for (const [error, expected, code] of [
        [{ status: 400 }, 400, 'BAD_REQUEST'],
        [{ status: 413 }, 413, 'PAYLOAD_TOO_LARGE'],
        [{ status: 415 }, 415, 'UNSUPPORTED_MEDIA_TYPE'],
        [unique, 409, 'CONFLICT'],
        [new KnownError('P2025'), 404, 'NOT_FOUND'],
        [new KnownError('P1001'), 503, 'UNAVAILABLE'],
        [new Error('passwordHash riêng tư'), 500, 'INTERNAL_ERROR'],
      ] as const) {
        errorHandler(error, { id: 'req' }, { status, json }, jest.fn());
        expect(status).toHaveBeenLastCalledWith(expected);
        expect(json).toHaveBeenLastCalledWith({
          error: {
            code,
            message: expect.any(String),
            details: expect.any(Array),
          },
        });
      }
      expect(JSON.stringify(json.mock.calls)).not.toMatch(
        /passwordHash|Nội dung lỗi riêng/,
      );
      expect(log).toHaveBeenCalledWith('Lỗi xử lý yêu cầu', 'req');
    } finally {
      log.mockRestore();
    }
  });
});

it('chỉ nhận JSON, trả lỗi tiếng Việt và cho phép đăng xuất với body rỗng', () => {
  type Request = {
    body?: object;
    headers: Record<string, string>;
    is: (type: string) => string | false | null;
  };
  const { validateBody } = inventory.load(
    'backend/src/middleware/validate.ts',
  ) as {
    validateBody: (
      schema: z.ZodType,
      allowEmpty?: boolean,
    ) => (req: Request, res: unknown, next: () => void) => void;
  };
  const { logoutSchema } = inventory.load(
    'backend/src/modules/auth/auth.schema.ts',
  ) as Record<string, z.ZodType>;
  const login = validateBody(z.strictObject({ name: z.string() }));
  const next = jest.fn();
  const request = {
    headers: { 'content-length': '20' },
    is: () => null,
    body: { name: 'An' },
  };
  expect(() => login(request, {}, next)).toThrow(
    expect.objectContaining({ status: 415 }),
  );
  const json = { ...request, is: () => 'application/json' };
  expect(() => login({ ...json, body: { name: 1 } }, {}, next)).toThrow(
    expect.objectContaining({
      status: 422,
      details: [{ path: 'name', message: 'Giá trị sai kiểu' }],
    }),
  );
  login(json, {}, next);
  validateBody(logoutSchema, true)({ headers: {}, is: () => null }, {}, next);
  expect(next).toHaveBeenCalledTimes(2);
});

it('CORS chỉ cấp quyền cho origin đã cấu hình và giữ Vary', async () => {
  const origin = 'https://app.example.com';
  const rendered = await render(
    {
      ...shopSample,
      middleware: { cors: { enabled: true, origins: [origin] } },
    },
    {
      'backend/src/config/env.ts': { env: { CORS_ORIGIN: origin } },
    },
  );
  const { cors } = rendered.load('backend/src/middleware/cors.ts') as {
    cors: (req: object, res: object, next: () => void) => void;
  };
  const res = {
    vary: jest.fn(),
    setHeader: jest.fn(),
    status: jest.fn().mockReturnThis(),
    end: jest.fn(),
  };
  const next = jest.fn();
  cors(
    { get: () => 'https://app.example.com.evil.test', method: 'OPTIONS' },
    res,
    next,
  );
  expect(res.vary).toHaveBeenCalledWith('Origin');
  expect(res.setHeader).not.toHaveBeenCalled();
  cors({ get: () => origin, method: 'OPTIONS' }, res, next);
  expect(res.setHeader).toHaveBeenCalledWith(
    'Access-Control-Allow-Origin',
    origin,
  );
  expect(res.status).toHaveBeenCalledWith(204);
  expect(next).toHaveBeenCalledTimes(1);
});

it('giới hạn số nhóm ở DB và xếp nhóm chỉ có null sau nhóm có số', async () => {
  const sample = structuredClone(inventorySample);
  const price = sample.entities
    .find((entity) => entity.name === 'Product')!
    .fields.find((field) => field.name === 'price')!;
  price.required = false;
  const groupBy = jest
    .fn()
    .mockResolvedValueOnce([{ category: 'Food', _sum: { price: 20 } }])
    .mockResolvedValueOnce([{ category: null, _sum: { price: null } }]);
  const rendered = await render(sample, prismaStub({ product: { groupBy } }));
  const { statsGroupProduct } = rendered.load(
    'backend/src/modules/product/product.service.ts',
  ) as {
    statsGroupProduct: (query: object, user: typeof actor) => Promise<unknown>;
  };
  await expect(
    statsGroupProduct({ metric: 'sum', field: 'price', by: 'category' }, actor),
  ).resolves.toEqual([
    { key: 'Food', label: 'Food', value: 20 },
    { key: null, label: '(trống)', value: null },
  ]);
  expect(groupBy).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({
      take: 50,
      where: { AND: [{ AND: [{}] }, { price: { not: null } }] },
    }),
  );
  expect(groupBy).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({
      take: 49,
      where: {
        AND: [
          { AND: [{}] },
          { price: null },
          { OR: [{ category: { notIn: ['Food'] } }, { category: null }] },
        ],
      },
    }),
  );
});
