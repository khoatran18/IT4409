import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import {
  createEmptyProject,
  inventorySample,
  schoolAdminSample,
  shopSample,
  type ProjectSchema,
} from '@codeflow/schema';
import { generate } from './pipeline';
import { buildContext } from './steps/build-context';
import { nameForms, normalize } from './steps/normalize';
import { PLACEHOLDER_DEPLOY, SchemaValidationError } from './types';

describe('generator pipeline', () => {
  it('sinh đúng bộ file từ schema mẫu', async () => {
    const files = await generate(schoolAdminSample);
    expect(files.map((f) => f.path)).toEqual([
      '.env.example',
      '.gitignore',
      'README.md',
      'backend/.dockerignore',
      'backend/.env.example',
      'backend/Dockerfile',
      'backend/package.json',
      'backend/prisma.config.ts',
      'backend/prisma/schema.prisma',
      'backend/src/app.ts',
      'backend/src/config/env.ts',
      'backend/src/lib/filter.ts',
      'backend/src/lib/input.ts',
      'backend/src/lib/prisma.ts',
      'backend/src/lib/query.ts',
      'backend/src/lib/scope.ts',
      'backend/src/lib/transaction.ts',
      'backend/src/lib/validation-message.ts',
      'backend/src/middleware/auth.ts',
      'backend/src/middleware/errorHandler.ts',
      'backend/src/middleware/logger.ts',
      'backend/src/middleware/loginLockout.ts',
      'backend/src/middleware/rateLimit.ts',
      'backend/src/middleware/rbac.ts',
      'backend/src/middleware/securityHeaders.ts',
      'backend/src/middleware/validate.ts',
      'backend/src/modules/auth/auth.routes.ts',
      'backend/src/modules/auth/auth.schema.ts',
      'backend/src/modules/auth/auth.service.ts',
      'backend/src/modules/auth/permissions.ts',
      'backend/src/modules/student/student.controller.ts',
      'backend/src/modules/student/student.routes.ts',
      'backend/src/modules/student/student.schema.ts',
      'backend/src/modules/student/student.service.ts',
      'backend/src/modules/users/users.routes.ts',
      'backend/src/modules/users/users.schema.ts',
      'backend/src/modules/users/users.service.ts',
      'backend/src/seed.ts',
      'backend/src/server.ts',
      'backend/tsconfig.json',
      'docker-compose.yml',
      'frontend/.dockerignore',
      'frontend/Dockerfile',
      'frontend/index.html',
      'frontend/nginx.conf',
      'frontend/package.json',
      'frontend/src/App.tsx',
      'frontend/src/api/client.ts',
      'frontend/src/api/errors.ts',
      'frontend/src/api/student.api.ts',
      'frontend/src/api/types.ts',
      'frontend/src/auth/AuthContext.tsx',
      'frontend/src/auth/ChangePasswordPage.tsx',
      'frontend/src/auth/CredentialField.tsx',
      'frontend/src/auth/LoginPage.tsx',
      'frontend/src/auth/ProtectedRoute.tsx',
      'frontend/src/auth/UsersPage.tsx',
      'frontend/src/auth/userActions.ts',
      ...[
        'Button',
        'Card',
        'Chart',
        'Checkbox',
        'Container',
        'EntityField',
        'Form',
        'Grid',
        'Heading',
        'Input',
        'InvalidComponent',
        'RefSelect',
        'SearchField',
        'Select',
        'Stat',
        'Table',
        'Text',
        'Unsupported',
      ].map((name) => `frontend/src/components/${name}.tsx`),
      'frontend/src/layout/AppLayout.tsx',
      'frontend/src/lib/entities.ts',
      'frontend/src/lib/fields.ts',
      'frontend/src/lib/filters.ts',
      'frontend/src/lib/useFormValidation.ts',
      'frontend/src/lib/validation.ts',
      'frontend/src/main.tsx',
      'frontend/src/pages/PagePlaceholder.tsx',
      'frontend/src/pages/StudentsPage.tsx',
      'frontend/src/pages/student/DetailPage.tsx',
      'frontend/src/pages/student/FormPage.tsx',
      'frontend/src/pages/student/ListPage.tsx',
      'frontend/src/routes.ts',
      'frontend/src/runtime/PageState.tsx',
      'frontend/src/runtime/props.ts',
      'frontend/src/styles.css',
      'frontend/src/types/student.ts',
      'frontend/src/workflows/index.ts',
      'frontend/src/workflows/runtime.ts',
      'frontend/src/workflows/types.ts',
      'frontend/tsconfig.json',
      'frontend/vite.config.ts',
      'start.bat',
      'start.ps1',
      'start.sh',
      'stop.bat',
      'stop.ps1',
      'stop.sh',
    ]);
  });

  it('không xuất thư mục __tests__ của template', async () => {
    expect(
      (await generate(schoolAdminSample)).some((f) =>
        f.path.includes('__tests__'),
      ),
    ).toBe(false);
  });

  it('khớp snapshot', async () => {
    expect(await generate(schoolAdminSample)).toMatchSnapshot();
  });

  it('khớp snapshot với schema mẫu thứ hai', async () => {
    const files = await generate(inventorySample);
    expect(
      files.filter((f) => f.path.startsWith('backend/')),
    ).toMatchSnapshot();
  });

  it('khớp snapshot với schema có quan hệ ref', async () => {
    const files = await generate(shopSample);
    expect(
      files.filter(
        (f) =>
          f.path === 'backend/prisma/schema.prisma' ||
          f.path.startsWith('backend/src/modules/order/'),
      ),
    ).toMatchSnapshot();
  });

  it('prisma có khóa ngoại Restrict, quan hệ ngược, index và ownerId bắt buộc', async () => {
    const files = await generate({
      ...shopSample,
      entities: shopSample.entities.map((e) => ({
        ...e,
        ownerOnly: e.name === 'Order',
      })),
    });
    const prisma = files.find(
      (f) => f.path === 'backend/prisma/schema.prisma',
    )!.content;
    expect(prisma).toContain('customerId String\n');
    expect(prisma).toContain('onDelete: Restrict');
    expect(prisma).toContain(
      'orderByCustomer Order[] @relation("Order_customer")',
    );
    expect(prisma).toContain('@@index([customerId])');
    expect(prisma).toContain('ownerId   String\n');
    expect(prisma).toContain('owner     User');
    expect(prisma).toContain('ownedOrder Order[]');
    const service = files.find(
      (f) => f.path === 'backend/src/modules/order/order.service.ts',
    )!.content;
    expect(service).toContain('ownerScope');
  });

  it('xác định: cùng input cho cùng output', async () => {
    expect(await generate(structuredClone(schoolAdminSample))).toEqual(
      await generate(schoolAdminSample),
    );
  });

  it('prisma schema có model và field từ entity', async () => {
    const prisma = (await generate(schoolAdminSample)).find(
      (f) => f.path === 'backend/prisma/schema.prisma',
    );
    expect(prisma?.content).toContain('model Student {');
    expect(prisma?.content).toContain('name String');
    expect(prisma?.content).toContain('email String? @unique');
    expect(prisma?.content).toContain('age Float?');
    expect(prisma?.content).toContain('@@map("students")');
    expect(prisma?.content).toContain('provider = "postgresql"');
  });

  it('chọn provider theo meta.database', async () => {
    const mysql = {
      ...schoolAdminSample,
      meta: { ...schoolAdminSample.meta, database: 'mysql' },
    };
    const files = await generate(mysql);
    expect(
      files.find((f) => f.path === 'backend/prisma/schema.prisma')?.content,
    ).toContain('provider = "mysql"');
    expect(
      files.find((f) => f.path === 'docker-compose.yml')?.content,
    ).toContain('image: mysql:8');
  });

  it('báo lỗi validate kèm đường dẫn', async () => {
    const invalid = {
      ...schoolAdminSample,
      entities: [{ name: '1bad', fields: [] }],
    };
    const err = await generate(invalid).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SchemaValidationError);
    expect((err as SchemaValidationError).issues[0].path).toBe(
      'entities[0].name',
    );
  });

  it('báo lỗi nghiệp vụ ngoài Zod', async () => {
    const invalid = structuredClone(schoolAdminSample);
    invalid.permissions.Ghost = { admin: 'CRUD' };
    const err = await generate(invalid).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SchemaValidationError);
    expect((err as SchemaValidationError).issues).toEqual([
      expect.objectContaining({
        path: 'permissions.Ghost',
        code: 'UNKNOWN_REF',
      }),
    ]);
  });

  it('tên và title người dùng nhập không phá cú pháp file sinh ra', async () => {
    const hostile = structuredClone(inventorySample);
    hostile.meta.name = 'Kho "A" <b>&</b> `x` ${y}';
    hostile.pages[0].title = 'Hàng "mới" <script>alert(1)</script> {x}';
    hostile.entities[0].fields[5].options = ['A"B', "C'D", 'E`F${G}', 'Other'];
    const files = await generate(hostile);
    const get = (path: string) => files.find((f) => f.path === path)!.content;

    expect(JSON.parse(get('backend/package.json')).name).toBe(
      'kho-a-b-b-x-y-backend',
    );
    expect(get('backend/src/server.ts')).toContain('${y}');
    expect(get('backend/src/modules/product/product.schema.ts')).toContain(
      '${G}',
    );
    for (const file of files.filter((f) => /\.tsx?$/.test(f.path))) {
      const { diagnostics } = ts.transpileModule(file.content, {
        fileName: file.path,
        reportDiagnostics: true,
        compilerOptions: { jsx: ts.JsxEmit.Preserve },
      });
      expect({ path: file.path, diagnostics }).toEqual({
        path: file.path,
        diagnostics: [],
      });
    }
    expect(get('frontend/index.html')).not.toContain('<b>');
    expect(get('frontend/src/App.tsx')).not.toContain('<script>');
  });

  it('format bằng Prettier nhưng giữ nguyên file không có parser', async () => {
    const files = await generate(schoolAdminSample);
    const get = (path: string) => files.find((f) => f.path === path)!.content;
    expect(get('backend/src/app.ts')).not.toMatch(/\{\{|\}\}\}/);
    expect(get('backend/package.json')).toMatch(/^\{\n  "name"/);
    expect(get('backend/prisma/schema.prisma')).toContain('model Student {');
  });

  it('project rỗng không sinh file theo entity', async () => {
    const paths = (await generate(createEmptyProject('empty'))).map(
      (f) => f.path,
    );
    expect(paths).not.toContain(
      'backend/src/modules/student/student.routes.ts',
    );
    expect(paths).toContain('docker-compose.yml');
  });

  describe('quy ước thư mục templates', () => {
    let dir: string;
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'cf-tpl-'));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    const write = (rel: string, content: string) => {
      const full = join(dir, rel);
      mkdirSync(join(full, '..'), { recursive: true });
      writeFileSync(full, content);
    };

    it('.hbs có biến, file khác copy nguyên, __entity__ và __page__ lặp, file rỗng bị bỏ', async () => {
      write('root/readme.md.hbs', '# {{project.name}}');
      write('frontend/raw/{{keep}}.txt', 'giữ {{nguyên}}');
      write('frontend/src/api/__entity__.api.ts.hbs', '{{entity.pluralKebab}}');
      write('frontend/src/pages/__page__.tsx.hbs', '{{page.route}}');
      write(
        'frontend/src/register.tsx.hbs',
        '{{#if auth.allowSelfRegister}}x{{/if}}\n',
      );

      const files = await generate(schoolAdminSample, { templatesDir: dir });
      expect(files).toEqual([
        { path: 'frontend/raw/{{keep}}.txt', content: 'giữ {{nguyên}}' },
        { path: 'frontend/src/api/student.api.ts', content: 'students;\n' },
        { path: 'frontend/src/pages/StudentsPage.tsx', content: '/students' },
        { path: 'readme.md', content: '# school-admin\n' },
      ]);
    });
  });
  describe('middleware tùy chỉnh', () => {
    const build = async (middleware: ProjectSchema['middleware']) => {
      const files = await generate({ ...schoolAdminSample, middleware });
      const get = (path: string) => files.find((f) => f.path === path)?.content;
      return { files, get };
    };

    it('mặc định: header bảo mật, logger, rate limit và khóa đăng nhập bật, CORS tắt', async () => {
      const { files, get } = await build(undefined);
      const paths = files.map((f) => f.path);
      expect(paths).toContain('backend/src/middleware/securityHeaders.ts');
      expect(paths).toContain('backend/src/middleware/loginLockout.ts');
      expect(paths).not.toContain('backend/src/middleware/cors.ts');
      const app = get('backend/src/app.ts')!;
      expect(app).toContain('app.use(securityHeaders)');
      expect(app).toContain('app.use(logger)');
      expect(app).toContain('rateLimit(env.RATE_LIMIT_PER_MIN)');
      expect(app).not.toContain('app.use(cors)');
      expect(app).not.toContain('middleware/cors');
    });

    it('tắt từng middleware thì bỏ khỏi app và không sinh file thừa', async () => {
      const { files, get } = await build({
        logger: { enabled: false },
        rateLimit: { enabled: false },
        securityHeaders: { enabled: false },
        loginLockout: { enabled: false },
      });
      const paths = files.map((f) => f.path);
      expect(paths).not.toContain('backend/src/middleware/securityHeaders.ts');
      expect(paths).not.toContain('backend/src/middleware/loginLockout.ts');
      const app = get('backend/src/app.ts')!;
      expect(app).not.toContain('app.use(securityHeaders)');
      expect(app).not.toContain('middleware/securityHeaders');
      expect(app).not.toContain('app.use(logger)');
      expect(app).not.toContain('rateLimit(');
      const routes = get('backend/src/modules/auth/auth.routes.ts')!;
      expect(routes).not.toContain('assertNotLocked');
      expect(routes).toContain('const strictLimit: RequestHandler');
      expect(get('.env.example')).not.toContain('RATE_LIMIT_PER_MIN');
      expect(get('docker-compose.yml')).not.toContain('LOCKOUT_');
    });

    it('bật CORS: sinh cors.ts, gắn vào app và ghi origin vào .env, compose, env.ts', async () => {
      const origins = ['https://app.example.com', 'http://localhost:5173'];
      const { files, get } = await build({ cors: { enabled: true, origins } });
      expect(files.map((f) => f.path)).toContain(
        'backend/src/middleware/cors.ts',
      );
      expect(get('backend/src/app.ts')).toContain('app.use(cors)');
      const list = origins.join(',');
      expect(get('.env.example')).toContain(`CORS_ORIGIN=${list}`);
      expect(get('docker-compose.yml')).toContain(
        `CORS_ORIGIN: \${CORS_ORIGIN:-${list}}`,
      );
      expect(get('backend/src/config/env.ts')).toContain(list);
    });

    it('ghi giá trị số và thời hạn token vào env.ts, .env.example, compose', async () => {
      const { get } = await build({
        rateLimit: { perMinute: 250, loginPerMinute: 4 },
        loginLockout: { maxAttempts: 3, lockMinutes: 30 },
        session: { accessTtl: '30m', refreshTtl: '14d' },
      });
      const env = get('backend/src/config/env.ts')!;
      expect(env).toContain(
        'RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(250)',
      );
      expect(env).toContain('.default(4)');
      expect(env).toContain(
        'LOCKOUT_MAX_ATTEMPTS: z.coerce.number().int().min(1).default(3)',
      );
      expect(env).toContain("ttl.default('30m')");
      expect(env).toContain("ttl.default('14d')");
      expect(get('.env.example')).toContain('JWT_ACCESS_TTL=30m');
      expect(get('docker-compose.yml')).toContain(
        'RATE_LIMIT_PER_MIN: ${RATE_LIMIT_PER_MIN:-250}',
      );
      expect(get('README.md')).toContain('3 lần, khóa 30 phút');
    });

    it('bật CORS mà không có origin bị validator từ chối; origin sai định dạng bị Zod từ chối', async () => {
      const none = await generate({
        ...schoolAdminSample,
        middleware: { cors: { enabled: true, origins: [] } },
      }).catch((e: unknown) => e);
      expect(none).toBeInstanceOf(SchemaValidationError);
      expect((none as SchemaValidationError).issues[0].path).toBe(
        'middleware.cors.origins',
      );
      const bad = await generate({
        ...schoolAdminSample,
        middleware: { cors: { enabled: true, origins: ['*'] } },
      }).catch((e: unknown) => e);
      expect(bad).toBeInstanceOf(SchemaValidationError);
    });
  });
});

describe('normalize / buildContext', () => {
  it('nameForms cho tên ghép', () => {
    expect(nameForms('OrderItem')).toEqual({
      pascal: 'OrderItem',
      camel: 'orderItem',
      kebab: 'order-item',
      plural: 'orderItems',
      pluralKebab: 'order-items',
    });
  });

  it('thêm admin và user vào roles', () => {
    const { schema } = normalize({ ...schoolAdminSample, roles: ['staff'] });
    expect(schema.roles).toEqual(['admin', 'staff', 'user']);
  });

  it('sắp role theo thứ bậc: admin đầu, user cuối, role tùy chọn ở giữa', () => {
    const { schema } = normalize({
      ...schoolAdminSample,
      roles: ['user', 'staff', 'admin', 'manager', 'staff'],
    });
    expect(schema.roles).toEqual(['admin', 'staff', 'manager', 'user']);
  });

  it('điền quyền mặc định cho entity chưa khai báo, giữ nguyên phần đã khai báo', () => {
    const { schema } = normalize({
      ...inventorySample,
      permissions: { Supplier: { manager: 'R' } },
    });
    expect(schema.permissions).toEqual({
      Product: { admin: 'CRUD', user: 'R' },
      Category: { admin: 'CRUD', user: 'R' },
      Supplier: { admin: 'CRUD', manager: 'R' },
      StockLog: { admin: 'CRUD', user: 'R' },
    });
  });

  it('điền props mặc định của component mà không ghi đè giá trị đã đặt', () => {
    const { schema } = normalize(inventorySample);
    const [heading, table, button] = schema.pages[0].components;
    expect(heading.props).toEqual({ text: 'Kho hàng', level: 2 });
    expect(table.props).toMatchObject({
      pageSize: 10,
      actions: ['edit', 'delete'],
    });
    expect(button.props).toEqual({
      text: 'Thêm sản phẩm',
      variant: 'primary',
      disabled: false,
    });
    expect(inventorySample.pages[0].components[1].props).not.toHaveProperty(
      'pageSize',
    );
  });

  it('buildContext trả đúng TemplateContext', () => {
    const ctx = buildContext(normalize(schoolAdminSample), PLACEHOLDER_DEPLOY);
    expect(ctx.project).toEqual({
      name: 'school-admin',
      kebabName: 'school-admin',
      version: 1,
    });
    expect(ctx.db).toEqual({ id: 'postgres' });
    expect(ctx.entities[0]).toMatchObject({
      name: 'Student',
      pascal: 'Student',
      plural: 'students',
      pluralKebab: 'students',
      ownerOnly: false,
      permissions: { admin: 'CRUD', user: 'R' },
    });
    expect(ctx.entities[0].fields[1]).toEqual({
      name: 'email',
      type: 'string',
      required: false,
      unique: true,
      options: [],
    });
    expect(ctx.pages[0]).toMatchObject({
      id: 'p1',
      route: '/students',
      componentName: 'StudentsPage',
    });
  });

  describe('theme của app sinh ra', () => {
    const css = async (theme?: { accent?: string; radius?: number }) =>
      (await generate({ ...schoolAdminSample, theme })).find(
        (f) => f.path === 'frontend/src/styles.css',
      )!.content;

    it('không khai báo theme thì dùng màu xanh và bo góc mặc định', async () => {
      const content = await css();
      expect(content).toContain('--accent: #2563eb');
      expect(content).toContain('--radius: 6px');
    });

    it('ghi màu nhấn và bo góc vào styles.css', async () => {
      const content = await css({ accent: '#c4501b', radius: 12 });
      expect(content).toContain('--accent: #c4501b');
      expect(content).toContain('--radius: 12px');
      expect(content).not.toContain('#2563eb');
    });

    it('component dùng biến CSS thay vì màu cố định', async () => {
      const files = await generate({
        ...schoolAdminSample,
        theme: { accent: '#15803d' },
      });
      const button = files.find(
        (f) => f.path === 'frontend/src/components/Button.tsx',
      )!;
      expect(button.content).toContain('var(--accent)');
      expect(button.content).not.toContain('#2563eb');
    });

    it('màu sai định dạng bị từ chối, không lọt vào CSS', async () => {
      const err = await generate({
        ...schoolAdminSample,
        theme: { accent: 'red; } body { display:none' },
      }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(SchemaValidationError);
      expect((err as SchemaValidationError).issues[0].path).toBe(
        'theme.accent',
      );
    });

    it('bo góc ngoài 0..16 bị từ chối', async () => {
      const err = await generate({
        ...schoolAdminSample,
        theme: { radius: 40 },
      }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(SchemaValidationError);
    });
  });
});
