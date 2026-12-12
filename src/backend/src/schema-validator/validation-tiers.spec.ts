import {
  createEmptyProject,
  inventorySample,
  type ComponentNode,
  type ProjectSchema,
} from '@codeflow/schema';
import { transpileModule, ModuleKind, ScriptTarget, JsxEmit } from 'typescript';
import { generate } from '../generator/pipeline';
import { SchemaValidationError } from '../generator/types';
import { checkProject, validateDraft, validateProject } from './index';
import { LIMITS, SCHEMA_BUDGET } from './db-limits';

const page = (components: ComponentNode[] = [], route = '/kiem-tra') => ({
  id: 'p1',
  title: 'Kiểm tra 🚀',
  route,
  requireRole: [],
  components,
});
const project = (over: Partial<ProjectSchema> = {}) => ({
  ...createEmptyProject('Kiểm tra'),
  ...over,
});
const components = (type: string, props: Record<string, unknown>) =>
  project({ pages: [page([{ id: 'c1', type, props }])] });

function draftErrors(input: unknown) {
  const parsed = validateDraft(input);
  return 'errors' in parsed ? parsed.errors.map(({ path }) => path) : [];
}

const generateErrors = (input: unknown) =>
  validateProject(input).errors.map(({ path }) => path);

describe('hai mức kiểm tra schema', () => {
  it.each(['êf', '2', 1.5, 0, 7, null, 1e100])(
    'chặn cấp tiêu đề sai: %p',
    (level) => {
      const schema = components('Heading', { level });
      const path = 'pages[0].components[0].props.level';
      expect(draftErrors(schema)).toEqual([path]);
      expect(generateErrors(schema)).toEqual([path]);
      expect(checkProject(schema).valid).toBe(false);
    },
  );

  it.each([1, 2, 3, 4, 5, 6])('chấp nhận cấp tiêu đề %i', (level) => {
    const schema = components('Heading', { level, text: 'Tiếng Việt 😀' });
    expect(draftErrors(schema)).toEqual([]);
    expect(validateProject(schema).valid).toBe(true);
  });

  it.each([
    ['Text', 'content', 'x'.repeat(LIMITS.string + 1), 'Xin chào'],
    ['Button', 'disabled', 'false', false],
    ['Input', 'type', 'unknown', 'number'],
    ['Container', 'gap', -1, 0],
    ['Grid', 'columns', 5, 4],
    ['Table', 'pageSize', 101, 100],
    ['Table', 'actions', ['drop'], ['delete']],
    ['Table', 'columns', [4], ['id']],
    ['Form', 'mode', 'remove', 'edit'],
    ['Stat', 'metric', 'maxx', 'count'],
    ['Chart', 'chartType', 'radar', 'bar'],
    ['Select', 'entity', 'Bảng', 'Order'],
    ['Select', 'options', ['A', 'A'], ['A', 'B']],
  ])('kiểm tra %s.%s ngay khi lưu', (type, prop, bad, good) => {
    expect(draftErrors(components(type, { [prop]: bad })).join()).toContain(
      `.props.${prop}`,
    );
    expect(draftErrors(components(type, { [prop]: good }))).toEqual([]);
  });

  it('lưu bản nháp còn thiếu bảng, lựa chọn và cột, rồi báo đúng nơi khi sinh ứng dụng', async () => {
    const schema = project({
      entities: [
        {
          name: 'Order',
          ownerOnly: false,
          fields: [
            { name: 'client', type: 'ref' },
            { name: 'status', type: 'enum' },
          ],
        },
      ],
      pages: [
        page([
          {
            id: 'table',
            type: 'Table',
            props: { entity: 'Order', columns: [] },
          },
        ]),
      ],
    });
    expect(draftErrors(schema)).toEqual([]);
    expect(generateErrors(schema)).toEqual(
      expect.arrayContaining([
        'entities[0].fields[0].entity',
        'entities[0].fields[1].options',
        'pages[0].components[0].props.columns',
      ]),
    );
    await expect(generate(schema)).rejects.toBeInstanceOf(
      SchemaValidationError,
    );
  });

  it('chặn sự kiện sai, khóa thừa, mã trùng hoặc sai định dạng', () => {
    const bad = project({
      pages: [
        page([
          {
            id: 'c1',
            type: 'Button',
            props: { unknown: true },
            events: { onClick: 'có dấu', onLoad: 'wf1' },
          },
          {
            id: 'c1',
            type: 'Text',
            props: {},
            children: [{ id: '.', type: 'Heading', props: {} }],
          },
        ]),
      ],
    });
    expect(draftErrors(bad)).toEqual(
      expect.arrayContaining([
        'pages[0].components[0].props.unknown',
        'pages[0].components[0].events.onClick',
        'pages[0].components[0].events.onLoad',
        'pages[0].components[1].id',
        'pages[0].components[1].children',
        'pages[0].components[1].children[0].id',
      ]),
    );
    expect(
      draftErrors({
        ...project(),
        auth: { allowSelfRegister: true, role: 'admin' },
      }),
    ).toEqual(['auth.role']);
    expect(
      draftErrors(
        project({
          pages: [
            page([
              {
                id: 'c1',
                type: 'Button',
                props: {},
                events: { onClick: 'wf-1' },
              },
            ]),
          ],
        }),
      ),
    ).toEqual([]);
  });

  it('kiểm tra quyền, vai trò và cách đặt đường dẫn', () => {
    const schema = project({
      roles: ['admin', 'user', 'phụ-trách'],
      entities: [{ name: 'Item', ownerOnly: false, fields: [] }],
      permissions: { Item: { admin: 'R', user: 'R' } },
      pages: [page([], '/items//edit')],
    });
    expect(draftErrors(schema)).toEqual(
      expect.arrayContaining([
        'roles[2]',
        'permissions.Item.admin',
        'pages[0].route',
      ]),
    );
    expect(
      draftErrors({ ...schema, permissions: { Item: { user: 'RC' } } }),
    ).toContain('permissions.Item.user');
    schema.roles[2] = 'sales-lead';
    schema.permissions.Item.admin = 'CRUD';
    schema.pages[0].route = '/edit/:id';
    expect(draftErrors(schema)).toEqual([]);
  });

  it('kiểm tra định dạng và giới hạn giá trị mặc định theo trường', () => {
    const schema = project({
      entities: [
        {
          name: 'Item',
          ownerOnly: false,
          fields: [
            { name: 'created', type: 'date', default: '2025-02-29' },
            { name: 'price', type: 'number', default: '1' },
            { name: 'status', type: 'enum', default: false, options: ['Chờ'] },
            {
              name: 'title',
              type: 'string',
              default: 'a'.repeat(LIMITS.string + 1),
            },
          ],
        },
      ],
    });
    expect(draftErrors(schema)).toEqual(
      expect.arrayContaining(
        [0, 1, 2, 3].map((i) => `entities[0].fields[${i}].default`),
      ),
    );
    schema.entities[0].fields[0].default = '2024-02-29';
    schema.entities[0].fields[1].default = 1;
    schema.entities[0].fields[2].default = 'Chờ';
    schema.entities[0].fields[3].default = 'đ'.repeat(LIMITS.string);
    expect(draftErrors(schema)).toEqual([]);
    expect(generateErrors(schema)).toEqual(['entities[0].fields[0].default']);
  });

  it('kiểm tra màu, thời hạn, giới hạn gọi và địa chỉ CORS trước khi lưu', () => {
    for (const [over, path] of [
      [{ theme: { accent: 'red' } }, 'theme.accent'],
      [{ theme: { radius: 17 } }, 'theme.radius'],
      [
        { middleware: { rateLimit: { perMinute: 9 } } },
        'middleware.rateLimit.perMinute',
      ],
      [
        { middleware: { session: { accessTtl: '015m' } } },
        'middleware.session.accessTtl',
      ],
      [
        { middleware: { session: { accessTtl: '0m' } } },
        'middleware.session.accessTtl',
      ],
      [
        { middleware: { cors: { origins: ['https://example.test:99999'] } } },
        'middleware.cors.origins[0]',
      ],
      [
        {
          middleware: {
            cors: { origins: ['https://example.test', 'https://example.test'] },
          },
        },
        'middleware.cors.origins[1]',
      ],
    ] as const)
      expect(draftErrors({ ...project(), ...over })).toContain(path);
    const good = project({
      middleware: {
        cors: {
          enabled: true,
          origins: ['http://localhost:8080', 'https://example.test'],
        },
        rateLimit: { perMinute: 10 },
        session: { accessTtl: '1h', refreshTtl: '7d' },
      },
      theme: { accent: '#abFF00', radius: 16 },
    });
    expect(validateProject(good).valid).toBe(true);
    good.middleware!.cors!.origins = [];
    expect(draftErrors(good)).toEqual([]);
    expect(generateErrors(good)).toContain('middleware.cors.origins');
    good.middleware!.session!.refreshTtl = '1m';
    expect(generateErrors(good)).toContain('middleware.session.refreshTtl');
  });

  it('chặn cài đặt quy trình sai kiểu và kiểm tra điểm đến khi sinh', () => {
    const schema = project({
      pages: [page(), { ...page([], '/other'), id: 'p2' }],
      workflows: [
        {
          id: 'wf1',
          nodes: [
            { id: 'n1', type: 'delay', config: { ms: '500' } },
            {
              id: 'n2',
              type: 'callApi',
              config: { entity: 1, op: 'run', payload: ['sai'] },
            },
            { id: 'n3', type: 'navigate', config: { to: '//evil.test' } },
          ],
          edges: [
            { from: 'n1', to: 'n2' },
            { from: 'n2', to: 'n3' },
          ],
        },
      ],
      entities: [
        {
          name: 'Item',
          ownerOnly: false,
          fields: [{ name: 'price', type: 'number' }],
        },
      ],
    });
    expect(draftErrors(schema)).toEqual(
      expect.arrayContaining([
        'workflows[0].nodes[0].config.ms',
        'workflows[0].nodes[1].config.entity',
        'workflows[0].nodes[1].config.op',
        'workflows[0].nodes[1].config.payload',
        'workflows[0].nodes[2].config.to',
      ]),
    );
    const [delay, api, nav] = schema.workflows[0].nodes;
    delay.config = { ms: 0 };
    api.config = { entity: 'Item', op: 'create', payload: ['price=0'] };
    nav.config = {};
    expect(draftErrors(schema)).toEqual([]);
    expect(generateErrors(schema)).toEqual(['workflows[0].nodes[2].config.to']);
    nav.config.to = '/chua-co';
    expect(generateErrors(schema)).toEqual(['workflows[0].nodes[2].config.to']);
    nav.config.to = '/other';
    expect(validateProject(schema).valid).toBe(true);
    expect(validateProject(schema).warnings.map(({ path }) => path)).toContain(
      'workflows[0]',
    );
  });

  it('kiểm tra kiểu giá trị tĩnh trong bộ lọc và dữ liệu gửi đi', () => {
    const schema = project({
      entities: [
        {
          name: 'Item',
          ownerOnly: false,
          fields: [{ name: 'price', type: 'number' }],
        },
      ],
      pages: [
        page([
          {
            id: 'c1',
            type: 'Stat',
            props: {
              entity: 'Item',
              filterField: 'price',
              filterValue: '1e999',
            },
          },
        ]),
      ],
      workflows: [
        {
          id: 'wf1',
          nodes: [
            {
              id: 'n1',
              type: 'callApi',
              config: { entity: 'Item', op: 'create', payload: ['price=đắt'] },
            },
          ],
          edges: [],
        },
      ],
    });
    expect(draftErrors(schema)).toEqual([
      'pages[0].components[0].props.filterValue',
      'workflows[0].nodes[0].config.payload[0]',
    ]);
    schema.pages[0].components[0].props.filterValue = '2.5';
    schema.workflows[0].nodes[0].config.payload = ['price={{values.price}}'];
    expect(draftErrors(schema)).toEqual([]);
    expect(validateProject(schema).valid).toBe(true);
  });

  it('cần chọn thao tác dữ liệu và danh sách khi để nguồn lặp trống', () => {
    const schema = project({
      entities: [{ name: 'Item', ownerOnly: false, fields: [] }],
      workflows: [
        {
          id: 'wf1',
          nodes: [
            { id: 'a', type: 'callApi', config: { entity: 'Item' } },
            { id: 'b', type: 'forEach', config: { list: '' } },
          ],
          edges: [{ from: 'a', to: 'b' }],
        },
      ],
    });
    expect(draftErrors(schema)).toEqual([]);
    expect(generateErrors(schema)).toEqual([
      'workflows[0].nodes[0].config.op',
      'workflows[0].nodes[1].config.list',
    ]);
    schema.workflows[0].nodes[0].config.op = 'list';
    schema.workflows[0].nodes[1].config.list = 'result';
    expect(validateProject(schema).valid).toBe(true);
  });

  it('chặn vòng nối và hai cạnh cùng đi vào một bước', () => {
    const schema = project({
      workflows: [
        {
          id: 'wf1',
          nodes: [
            { id: 'a', type: 'confirm', config: { text: 'Tiếp tục?' } },
            { id: 'b', type: 'showMessage', config: { text: 'Xong' } },
          ],
          edges: [{ from: 'a', to: 'b', branch: 'true' }],
        },
      ],
    });
    expect(draftErrors(schema)).toEqual([]);
    schema.workflows[0].edges.push(
      { from: 'a', to: 'b', branch: 'false' },
      { from: 'b', to: 'a' },
    );
    expect(draftErrors(schema)).toEqual(
      expect.arrayContaining([
        'workflows[0].edges[1].to',
        'workflows[0].edges',
      ]),
    );
  });

  it('chặn quy trình gắn vào nút nhưng chưa có bước và cấu hình hiển thị thiếu', () => {
    const schema = project({
      entities: [{ name: 'Item', ownerOnly: false, fields: [] }],
      pages: [
        page([
          { id: 'b', type: 'Button', props: {}, events: { onClick: 'wf1' } },
          {
            id: 's',
            type: 'Select',
            props: { entity: 'Item', options: ['A'] },
          },
          { id: 'f', type: 'Form', props: { entity: 'Item', mode: 'edit' } },
        ]),
      ],
      workflows: [{ id: 'wf1', nodes: [], edges: [] }],
    });
    expect(draftErrors(schema)).toEqual([]);
    expect(generateErrors(schema)).toEqual(
      expect.arrayContaining([
        'workflows[0].nodes',
        'pages[0].components[1].props.options',
        'pages[0].components[2].props.mode',
      ]),
    );
    schema.pages[0].components[1].props = { options: ['A'] };
    schema.pages[0].components[2].props.mode = 'create';
    schema.workflows[0].nodes.push({
      id: 'n1',
      type: 'showMessage',
      config: { text: 'Xong' },
    });
    expect(validateProject(schema).valid).toBe(true);
  });

  it('chặn tên mã sinh ra trùng và liên kết bắt buộc tạo vòng', () => {
    const bad = project({
      meta: { name: 'CON', database: 'postgres', version: 1 },
      pages: [page([], '/123')],
      entities: [
        {
          name: 'A1_B',
          ownerOnly: false,
          fields: [
            { name: 'next', type: 'ref', entity: 'A_1B', required: true },
          ],
        },
        {
          name: 'A_1B',
          ownerOnly: false,
          fields: [
            { name: 'prev', type: 'ref', entity: 'A1_B', required: true },
          ],
        },
        { name: 'String', ownerOnly: false, fields: [] },
        { name: 'Box_Constructor', ownerOnly: false, fields: [] },
      ],
    });
    expect(generateErrors(bad)).toEqual(
      expect.arrayContaining([
        'meta.name',
        'pages[0].route',
        'entities[1].name',
        'entities[1].fields[0].required',
        'entities[2].name',
        'entities[3].name',
      ]),
    );
    expect(validateProject(inventorySample).valid).toBe(true);
  });

  it('schema qua kiểm tra sinh ra đường dẫn duy nhất và cú pháp TypeScript hợp lệ', async () => {
    const schema = project({
      pages: ['/bao-cao', '/bao/cao', '/ban-hang'].map((route, i) => ({
        ...page(
          [
            {
              id: `c${i}`,
              type: 'Heading',
              props: { text: `Tiếng Việt 🚀 {x} " '`, level: 1 + i },
            },
          ],
          route,
        ),
        id: `p${i}`,
      })),
    });
    for (const input of [
      schema,
      inventorySample,
      { ...schema, meta: { ...schema.meta, database: 'mysql' } },
    ]) {
      expect(validateProject(input).errors).toEqual([]);
      const files = await generate(input);
      expect(new Set(files.map(({ path }) => path)).size).toBe(files.length);
      for (const { path, content } of files.filter(({ path }) =>
        /\.tsx?$/.test(path),
      )) {
        const { diagnostics } = transpileModule(content, {
          fileName: path,
          reportDiagnostics: true,
          compilerOptions: {
            jsx: JsxEmit.ReactJSX,
            module: ModuleKind.ESNext,
            target: ScriptTarget.ES2022,
          },
        });
        expect({
          path,
          errors: diagnostics?.map(({ messageText }) => messageText),
        }).toEqual({ path, errors: [] });
      }
    }
  });
});

describe('giới hạn schema từ đầu vào JSON', () => {
  it('từ chối nhanh dữ liệu xấu ngẫu nhiên và giữ được văn bản tiếng Việt', () => {
    let seed = 415;
    const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
    const poison: unknown = JSON.parse('{"__proto__":{"untrusted":true}}');
    let deep: unknown = null;
    for (let i = 0; i < 5000; i++) deep = { item: deep };
    const large = Array.from({ length: SCHEMA_BUDGET.values * 2 }, () => ({}));
    const invalid = [
      poison,
      deep,
      large,
      '2',
      'êf',
      'x\0y',
      '\ud800',
      null,
      true,
      1e100,
    ];
    const started = performance.now();
    for (let i = 0; i < 160; i++) {
      const value = invalid[i < invalid.length ? i : next() % invalid.length];
      const schema = components('Heading', { level: value });
      expect(draftErrors(schema)).toHaveLength(1);
      expect(validateProject(schema).valid).toBe(false);
    }
    expect(performance.now() - started).toBeLessThan(2000);
    expect(
      draftErrors(components('Heading', { text: 'Tiếng Việt 😀', level: 5 })),
    ).toEqual([]);
  });

  it('chặn tên rất dài trước khi đổi kiểu chữ và sinh tên số nhiều', () => {
    const name = 'A'.repeat(50_000) + '1';
    const schema = project({
      entities: [{ name, ownerOnly: false, fields: [] }],
    });
    expect(draftErrors(schema)).toEqual(['entities[0].name']);
    expect(generateErrors(schema)).toEqual(['entities[0].name']);
  });

  it('giới hạn số bảng và tổng dung lượng kể cả khi từng chuỗi đúng giới hạn', () => {
    const entities = Array.from({ length: SCHEMA_BUDGET.entities }, (_, i) => ({
      name: `Item${i}`,
      ownerOnly: false,
      fields: [],
    }));
    expect(draftErrors(project({ entities }))).toEqual([]);
    expect(
      draftErrors(
        project({
          entities: [
            ...entities,
            { name: 'More', ownerOnly: false, fields: [] },
          ],
        }),
      ),
    ).toContain('entities');
    const text = 'ắ'.repeat(Math.floor(SCHEMA_BUDGET.bytes / 3));
    const entity = {
      name: 'Item',
      ownerOnly: false,
      fields: [{ name: 'one', type: 'text' as const, default: text }],
    };
    expect(draftErrors(project({ entities: [entity] }))).toEqual(['']);
    entity.fields[0].default = 'ắ'.repeat(100);
    expect(draftErrors(project({ entities: [entity] }))).toEqual([]);
  });
});

describe('cảnh báo quyền với entity ownerOnly', () => {
  const withPerm = (perm: string, ownerOnly = true) =>
    project({
      roles: ['admin', 'manager', 'user'],
      entities: [{ name: 'Note', ownerOnly, fields: [{ name: 'title', type: 'string' }] }],
      permissions: { Note: { admin: 'CRUD', manager: perm } },
    });

  it('role có R mà không có C thì cảnh báo (không chặn Generate)', () => {
    const result = validateProject(withPerm('R'));
    expect(result.warnings.map((w) => w.path)).toContain('permissions.Note.manager');
    expect(result.errors.map((e) => e.path)).not.toContain('permissions.Note.manager');
  });

  it('có C, hoặc entity không ownerOnly thì không cảnh báo', () => {
    for (const input of [withPerm('CR'), withPerm('R', false)]) {
      expect(validateProject(input).warnings.map((w) => w.path)).not.toContain('permissions.Note.manager');
    }
  });
});

describe('route trang trùng trang tự sinh của entity', () => {
  const entity = { name: 'Product', ownerOnly: false, fields: [{ name: 'name', type: 'string' as const }] };
  const withRoute = (route: string) => project({ entities: [entity], pages: [page([], route)] });

  it('cảnh báo vì trang tùy biến sẽ không bao giờ hiện', () => {
    for (const route of ['/products', '/products/new', '/products/:id', '/products/:id/edit']) {
      expect(validateProject(withRoute(route)).warnings.map((w) => w.path)).toContain('pages[0].route');
    }
  });

  it('route khác thì không cảnh báo', () => {
    expect(validateProject(withRoute('/inventory')).warnings.map((w) => w.path)).not.toContain('pages[0].route');
  });
});

describe('cảnh báo tên values của workflow', () => {
  it('gõ nhầm tên thì cảnh báo, không chặn Generate; tên đúng thì không', () => {
    const wrong = structuredClone(inventorySample);
    wrong.workflows.find((w) => w.id === 'quick-add')!.nodes[0].config.payload = ['name={{values.nmae}}', 'sku={{values.sku}}'];
    const report = validateProject(wrong);
    expect(report.valid).toBe(true);
    const warning = report.warnings.find((w) => w.path.endsWith('.config.payload'));
    expect(warning?.message).toContain('values.nmae');
    expect(validateProject(inventorySample).warnings).toEqual([]);
  });
});
