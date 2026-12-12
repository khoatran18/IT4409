import {
  inventorySample,
  schoolAdminSample,
  shopSample,
  type ProjectSchema,
} from '@codeflow/schema';
import { joinPath, validateProject, type SchemaIssue } from './index';

const clone = (sample: ProjectSchema) => structuredClone(sample);

const byPath = (a: { path: string }, b: { path: string }) =>
  a.path.localeCompare(b.path);

/** Sắp xếp cả hai vế để test không phụ thuộc thứ tự các luật chạy */
function expectErrors(
  schema: unknown,
  expected: Array<Pick<SchemaIssue, 'path' | 'code'>>,
) {
  expect(errorsOf(schema)).toEqual([...expected].sort(byPath));
}

function errorsOf(schema: unknown): Array<Pick<SchemaIssue, 'path' | 'code'>> {
  return validateProject(schema)
    .errors.map(({ path, code }) => ({ path, code }))
    .sort(byPath);
}

describe('validateProject', () => {
  it('chấp nhận hai schema mẫu', () => {
    for (const sample of [schoolAdminSample, inventorySample, shopSample]) {
      const report = validateProject(sample);
      expect(report.errors).toEqual([]);
      expect(report.valid).toBe(true);
    }
  });

  it('lỗi Zod trả đường dẫn dạng mảng', () => {
    const bad = clone(schoolAdminSample);
    bad.entities[0].name = '1bad';
    expectErrors(bad, [{ path: 'entities[0].name', code: 'INVALID' }]);
    expectErrors({}, [{ path: 'meta', code: 'REQUIRED' }]);
  });

  it('entity trùng tên (kể cả khác kiểu chữ) và tên dành riêng', () => {
    const bad = clone(schoolAdminSample);
    bad.entities.push({ name: 'student', ownerOnly: false, fields: [] });
    bad.entities.push({ name: 'User', ownerOnly: false, fields: [] });
    expectErrors(bad, [
      { path: 'entities[1].name', code: 'DUPLICATE' },
      { path: 'entities[2].name', code: 'INVALID' },
    ]);
  });

  it('field trùng, tên dành riêng, default sai kiểu', () => {
    const bad = clone(schoolAdminSample);
    bad.entities[0].fields.push(
      { name: 'Name', type: 'string' },
      { name: 'createdAt', type: 'date' },
      { name: 'nickname', type: 'string', default: 5 },
    );
    expectErrors(bad, [
      { path: 'entities[0].fields[3].name', code: 'DUPLICATE' },
      { path: 'entities[0].fields[4].name', code: 'INVALID' },
      { path: 'entities[0].fields[5].default', code: 'INVALID' },
    ]);
  });

  it('enum thiếu options, option trùng hoặc rỗng, default ngoài options', () => {
    const bad = clone(schoolAdminSample);
    bad.entities[0].fields.push(
      { name: 'a', type: 'enum' },
      { name: 'b', type: 'enum', options: ['x', 'x', ' '], default: 'z' },
    );
    expectErrors(bad, [
      { path: 'entities[0].fields[3].options', code: 'REQUIRED' },
      { path: 'entities[0].fields[4].options[1]', code: 'DUPLICATE' },
      { path: 'entities[0].fields[4].options[2]', code: 'INVALID' },
      { path: 'entities[0].fields[4].default', code: 'INVALID' },
    ]);
  });

  it('permissions tham chiếu entity hoặc role không tồn tại', () => {
    const bad = clone(schoolAdminSample);
    bad.permissions.Ghost = { admin: 'R' };
    bad.permissions.Student.boss = 'R';
    expectErrors(bad, [
      { path: 'permissions.Student.boss', code: 'UNKNOWN_REF' },
      { path: 'permissions.Ghost', code: 'UNKNOWN_REF' },
    ]);
  });

  it('page: route và id trùng, requireRole lạ', () => {
    const bad = clone(schoolAdminSample);
    bad.pages.push({
      ...clone(schoolAdminSample).pages[0],
      requireRole: ['boss'],
    });
    const errors = errorsOf(bad);
    expect(errors).toEqual(
      expect.arrayContaining([
        { path: 'pages[1].id', code: 'DUPLICATE' },
        { path: 'pages[1].route', code: 'DUPLICATE' },
        { path: 'pages[1].requireRole[0]', code: 'UNKNOWN_REF' },
      ]),
    );
  });

  it('component: type lạ, thiếu prop bắt buộc, tham chiếu entity/field/workflow', () => {
    const bad = clone(schoolAdminSample);
    bad.pages[0].components = [
      { id: 'a', type: 'Hologram', props: {} },
      { id: 'b', type: 'Table', props: {} },
      { id: 'c', type: 'Table', props: { entity: 'Ghost', columns: ['x'] } },
      {
        id: 'd',
        type: 'Table',
        props: { entity: 'Student', columns: ['name', 'salary'] },
      },
      { id: 'e', type: 'Form', props: {} },
      { id: 'f', type: 'Select', props: {} },
      {
        id: 'g',
        type: 'Container',
        props: {},
        events: { onClick: 'nope' },
        children: [{ id: 'g', type: 'Text', props: {} }],
      },
    ];
    expectErrors(bad, [
      { path: 'pages[0].components[0].type', code: 'UNKNOWN_REF' },
      { path: 'pages[0].components[1].props.entity', code: 'REQUIRED' },
      { path: 'pages[0].components[1].props.columns', code: 'REQUIRED' },
      { path: 'pages[0].components[2].props.entity', code: 'UNKNOWN_REF' },
      { path: 'pages[0].components[3].props.columns[1]', code: 'UNKNOWN_REF' },
      { path: 'pages[0].components[4].props.entity', code: 'REQUIRED' },
      { path: 'pages[0].components[5].props.options', code: 'REQUIRED' },
      { path: 'pages[0].components[6].children[0].id', code: 'DUPLICATE' },
      { path: 'pages[0].components[6].events.onClick', code: 'UNKNOWN_REF' },
      { path: 'pages[0].components[6].events.onClick', code: 'INVALID' },
    ]);
  });

  it('workflow: id, node, cạnh trỏ node không tồn tại', () => {
    const bad = clone(schoolAdminSample);
    bad.workflows.push({
      id: 'wf1',
      nodes: [
        { id: 'n1', type: 'navigate', config: {} },
        { id: 'n1', type: 'navigate', config: {} },
      ],
      edges: [{ from: 'n1', to: 'n9' }],
    });
    expectErrors(bad, [
      { path: 'workflows[1].id', code: 'DUPLICATE' },
      { path: 'workflows[1].nodes[1].id', code: 'DUPLICATE' },
      { path: 'workflows[1].edges[0].to', code: 'UNKNOWN_REF' },
    ]);
  });

  it('cảnh báo (không chặn) cho entity chưa có field và trang rỗng', () => {
    const schema = clone(schoolAdminSample);
    schema.entities.push({ name: 'Empty', ownerOnly: false, fields: [] });
    schema.pages.push({
      id: 'p2',
      route: '/blank',
      title: 'Trống',
      requireRole: [],
      components: [],
    });
    const report = validateProject(schema);
    expect(report.valid).toBe(true);
    expect(report.warnings.map((w) => w.path)).toEqual([
      'entities[1].fields',
      'pages[0].route',
      'pages[1].components',
    ]);
  });

  it('tên project không còn ký tự hợp lệ', () => {
    const bad = clone(schoolAdminSample);
    bad.meta.name = '###';
    expectErrors(bad, [{ path: 'meta.name', code: 'INVALID' }]);
  });
});

describe('joinPath', () => {
  it('ghép khóa và chỉ số', () => {
    expect(joinPath(['pages', 0, 'components', 1, 'props', 'entity'])).toBe(
      'pages[0].components[1].props.entity',
    );
  });
});

describe('quan hệ ref', () => {
  const orderFields = (schema: ProjectSchema) => schema.entities[1].fields;

  it('chấp nhận ref tới entity có thật và displayField hợp lệ', () => {
    expect(validateProject(shopSample).errors).toEqual([]);
  });

  it('entity đích không tồn tại hoặc là entity hệ thống', () => {
    const bad = clone(shopSample);
    orderFields(bad)[1].entity = 'Ghost';
    expectErrors(bad, [
      { path: 'entities[1].fields[1].entity', code: 'UNKNOWN_REF' },
    ]);
    orderFields(bad)[1].entity = 'User';
    expectErrors(bad, [
      { path: 'entities[1].fields[1].entity', code: 'INVALID' },
    ]);
    orderFields(bad)[1].entity = 'RefreshToken';
    expectErrors(bad, [
      { path: 'entities[1].fields[1].entity', code: 'INVALID' },
    ]);
  });

  it('displayField phải là field thường của entity', () => {
    const bad = clone(shopSample);
    bad.entities[0].displayField = 'khong-co';
    expectErrors(bad, [{ path: 'entities[0].displayField', code: 'INVALID' }]);
    bad.entities[0].displayField = 'id';
    expect(errorsOf(bad)).toEqual([]);
    const refDisplay = clone(shopSample);
    refDisplay.entities[1].displayField = 'customer';
    expectErrors(refDisplay, [
      { path: 'entities[1].displayField', code: 'INVALID' },
    ]);
  });

  it('ref không unique, không default, không trùng cột <tên>Id', () => {
    const bad = clone(shopSample);
    Object.assign(orderFields(bad)[1], { unique: true, default: 'x' });
    orderFields(bad).push({ name: 'customerId', type: 'string' });
    expectErrors(bad, [
      { path: 'entities[1].fields[1].unique', code: 'INVALID' },
      { path: 'entities[1].fields[1].default', code: 'INVALID' },
      { path: 'entities[1].fields[1].name', code: 'DUPLICATE' },
    ]);
  });

  it('tự tham chiếu được phép khi không bắt buộc', () => {
    const schema = clone(shopSample);
    schema.entities[0].fields.push({
      name: 'referrer',
      type: 'ref',
      entity: 'Customer',
    });
    expect(errorsOf(schema)).toEqual([]);
    schema.entities[0].fields[2].required = true;
    expectErrors(schema, [
      { path: 'entities[0].fields[2].required', code: 'INVALID' },
    ]);
  });

  it('cảnh báo field thường có entity; tên field owner bị dành riêng', () => {
    const schema = clone(schoolAdminSample);
    schema.entities[0].fields[0].entity = 'Student';
    expect(validateProject(schema).warnings.map((w) => w.path)).toContain(
      'entities[0].fields[0].entity',
    );
    schema.entities[0].fields.push({ name: 'owner', type: 'string' });
    expectErrors(schema, [
      { path: 'entities[0].fields[3].name', code: 'INVALID' },
    ]);
  });
});

describe('giới hạn theo database', () => {
  it('không cho unique trên field text (vượt giới hạn chỉ mục của cả Postgres lẫn MySQL)', () => {
    const schema = clone(inventorySample);
    schema.entities[0].fields.find((f) => f.name === 'description')!.unique =
      true;
    expectErrors(schema, [
      { path: 'entities[0].fields[2].unique', code: 'INVALID' },
    ]);
    schema.meta.database = 'mysql';
    expectErrors(schema, [
      { path: 'entities[0].fields[2].unique', code: 'INVALID' },
    ]);
  });
});

describe('Stat và bộ lọc cột của Table', () => {
  const withComponents = (
    components: Array<{ id: string; type: string; props: object }>,
  ) => {
    const schema = clone(inventorySample);
    schema.pages[0].components = components as never;
    return schema;
  };

  it('chấp nhận Stat count, sum có field number và Table có filterFields', () => {
    const schema = withComponents([
      { id: 's1', type: 'Stat', props: { entity: 'Product' } },
      {
        id: 's2',
        type: 'Stat',
        props: {
          entity: 'Product',
          metric: 'sum',
          field: 'price',
          filterField: 'category',
          filterValue: 'Food',
        },
      },
      {
        id: 't',
        type: 'Table',
        props: {
          entity: 'Product',
          columns: ['name'],
          filterFields: ['name', 'category', 'inStock', 'price', 'createdAt'],
        },
      },
    ]);
    expect(errorsOf(schema)).toEqual([]);
  });

  it('Stat: thiếu entity, metric lạ, field sai, filter lệch cặp', () => {
    const schema = withComponents([
      { id: 'a', type: 'Stat', props: {} },
      { id: 'b', type: 'Stat', props: { entity: 'Product', metric: 'median' } },
      { id: 'c', type: 'Stat', props: { entity: 'Product', metric: 'sum' } },
      {
        id: 'd',
        type: 'Stat',
        props: { entity: 'Product', metric: 'avg', field: 'name' },
      },
      {
        id: 'e',
        type: 'Stat',
        props: { entity: 'Product', filterField: 'category' },
      },
      {
        id: 'f',
        type: 'Stat',
        props: { entity: 'Product', filterField: 'nope', filterValue: 'x' },
      },
      {
        id: 'g',
        type: 'Stat',
        props: { entity: 'Product', filterField: 'price', filterValue: 'abc' },
      },
    ]);
    expectErrors(schema, [
      { path: 'pages[0].components[0].props.entity', code: 'REQUIRED' },
      { path: 'pages[0].components[1].props.metric', code: 'INVALID' },
      { path: 'pages[0].components[2].props.field', code: 'REQUIRED' },
      { path: 'pages[0].components[3].props.field', code: 'INVALID' },
      { path: 'pages[0].components[4].props.filterValue', code: 'REQUIRED' },
      { path: 'pages[0].components[5].props.filterField', code: 'UNKNOWN_REF' },
      { path: 'pages[0].components[6].props.filterValue', code: 'INVALID' },
    ]);
  });

  it('Table: filterFields phải là field có thật và không lặp', () => {
    const schema = withComponents([
      {
        id: 't',
        type: 'Table',
        props: {
          entity: 'Product',
          columns: ['name'],
          filterFields: ['name', 'ghost', 'name'],
        },
      },
      {
        id: 'u',
        type: 'Table',
        props: { entity: 'Product', columns: ['name'], filterFields: 'name' },
      },
    ]);
    expectErrors(schema, [
      {
        path: 'pages[0].components[0].props.filterFields[1]',
        code: 'UNKNOWN_REF',
      },
      {
        path: 'pages[0].components[0].props.filterFields[2]',
        code: 'DUPLICATE',
      },
      { path: 'pages[0].components[1].props.filterFields', code: 'INVALID' },
    ]);
  });
});

describe('Chart', () => {
  const withComponents = (
    components: Array<{ id: string; type: string; props: object }>,
  ) => {
    const schema = clone(inventorySample);
    schema.pages[0].components = components as never;
    return schema;
  };

  it('chấp nhận Chart theo enum, boolean, date với metric count và sum', () => {
    const schema = withComponents([
      { id: 'a', type: 'Chart', props: { entity: 'Product', groupBy: 'category' } },
      {
        id: 'b',
        type: 'Chart',
        props: { entity: 'Product', groupBy: 'inStock', metric: 'sum', field: 'price', chartType: 'pie' },
      },
      {
        id: 'c',
        type: 'Chart',
        props: { entity: 'Product', groupBy: 'releasedAt', chartType: 'line', filterField: 'category', filterValue: 'Food' },
      },
    ]);
    expect(errorsOf(schema)).toEqual([]);
  });

  it('Chart: thiếu entity/groupBy, field gom nhóm sai, chartType lạ, metric thiếu field số', () => {
    const schema = withComponents([
      { id: 'a', type: 'Chart', props: {} },
      { id: 'b', type: 'Chart', props: { entity: 'Product' } },
      { id: 'c', type: 'Chart', props: { entity: 'Product', groupBy: 'nope' } },
      { id: 'd', type: 'Chart', props: { entity: 'Product', groupBy: 'price' } },
      { id: 'e', type: 'Chart', props: { entity: 'Product', groupBy: 'description' } },
      { id: 'f', type: 'Chart', props: { entity: 'Product', groupBy: 'category', chartType: 'radar' } },
      { id: 'g', type: 'Chart', props: { entity: 'Product', groupBy: 'category', metric: 'sum' } },
      { id: 'h', type: 'Chart', props: { entity: 'Product', groupBy: 'category', metric: 'avg', field: 'name' } },
    ]);
    expectErrors(schema, [
      { path: 'pages[0].components[0].props.entity', code: 'REQUIRED' },
      { path: 'pages[0].components[0].props.groupBy', code: 'REQUIRED' },
      { path: 'pages[0].components[1].props.groupBy', code: 'REQUIRED' },
      { path: 'pages[0].components[2].props.groupBy', code: 'UNKNOWN_REF' },
      { path: 'pages[0].components[3].props.groupBy', code: 'INVALID' },
      { path: 'pages[0].components[4].props.groupBy', code: 'INVALID' },
      { path: 'pages[0].components[5].props.chartType', code: 'INVALID' },
      { path: 'pages[0].components[6].props.field', code: 'REQUIRED' },
      { path: 'pages[0].components[7].props.field', code: 'INVALID' },
    ]);
  });

  it('Chart theo field ref được chấp nhận', () => {
    const schema = clone(shopSample);
    schema.pages = [
      {
        id: 'p',
        route: '/x',
        title: 'X',
        requireRole: [],
        components: [
          { id: 'c', type: 'Chart', props: { entity: 'Order', groupBy: 'customer', metric: 'sum', field: 'total' } },
        ],
      },
    ];
    expect(errorsOf(schema)).toEqual([]);
  });
});

describe('sự kiện của trang (onLoad)', () => {
  it('chấp nhận onLoad trỏ tới workflow có thật', () => {
    const schema = clone(inventorySample);
    schema.pages[0].events = { onLoad: 'go-new-product' };
    expect(errorsOf(schema)).toEqual([]);
  });

  it('báo lỗi workflow không tồn tại và sự kiện không hỗ trợ', () => {
    const schema = clone(inventorySample);
    schema.pages[0].events = { onLoad: 'ghost', onClick: 'go-new-product' };
    expectErrors(schema, [
      { path: 'pages[0].events.onLoad', code: 'UNKNOWN_REF' },
      { path: 'pages[0].events.onClick', code: 'INVALID' },
    ]);
  });
});

describe('workflow: node mới và nội suy', () => {
  const withWorkflow = (nodes: ProjectSchema['workflows'][number]['nodes'], edges: ProjectSchema['workflows'][number]['edges'] = []) => {
    const schema = clone(inventorySample);
    // bỏ component đang gắn workflow mẫu để chỉ còn workflow đang kiểm tra
    for (const page of schema.pages) {
      page.components = [];
      delete page.events;
    }
    // bỏ hook của entity mẫu để chỉ còn workflow đang kiểm tra
    for (const entity of schema.entities) delete entity.hooks;
    schema.workflows = [{ id: 'wf', nodes, edges }];
    return schema;
  };

  it('chấp nhận workflow dùng đủ loại node', () => {
    const schema = withWorkflow(
      [
        { id: 'l', type: 'callApi', config: { entity: 'Product', op: 'list', saveAs: 'all' } },
        { id: 'f', type: 'forEach', config: { list: 'result' } },
        { id: 'c', type: 'condition', config: { source: 'item', field: 'quantity', operator: 'lt', value: '5' } },
        { id: 's', type: 'setVariable', config: { name: 'low', mode: 'append', value: '{{item.name}}' } },
        { id: 'q', type: 'confirm', config: { text: 'Có {{vars.low.length}} sản phẩm sắp hết, tiếp tục?' } },
        { id: 'w', type: 'delay', config: { ms: 100 } },
        { id: 'm', type: 'showMessage', config: { text: 'Sắp hết: {{vars.low}}' } },
        { id: 'n', type: 'navigate', config: { to: '/products' } },
        { id: 'u', type: 'callApi', config: { entity: 'Product', op: 'create', payload: ['name=A', 'quantity=5', 'inStock=true'] } },
      ],
      [
        { from: 'l', to: 'f' },
        { from: 'f', to: 'c', branch: 'body' },
        { from: 'c', to: 's', branch: 'true' },
        { from: 'f', to: 'q', branch: 'done' },
        { from: 'q', to: 'w', branch: 'true' },
        { from: 'w', to: 'm' },
        { from: 'm', to: 'u' },
        { from: 'q', to: 'n', branch: 'false' },
      ],
    );
    expect(errorsOf(schema)).toEqual([]);
  });

  it('callApi: entity lạ, op/idSource lạ, saveAs sai, payload sai cú pháp/field lạ/trùng', () => {
    const schema = withWorkflow([
      { id: 'a', type: 'callApi', config: { entity: 'Ghost', op: 'list' } },
      { id: 'b', type: 'callApi', config: { op: 'create' } },
      { id: 'c', type: 'callApi', config: { entity: 'Product', op: 'drop', idSource: 'cookie', saveAs: '1x' } },
      { id: 'd', type: 'callApi', config: { entity: 'Product', op: 'create', payload: ['name', 'zzz=1', 'price=1', 'price=2'] } },
    ]);
    expectErrors(schema, [
      { path: 'workflows[0].nodes[0].config.entity', code: 'UNKNOWN_REF' },
      { path: 'workflows[0].nodes[1].config.entity', code: 'REQUIRED' },
      { path: 'workflows[0].nodes[2].config.op', code: 'INVALID' },
      { path: 'workflows[0].nodes[2].config.idSource', code: 'INVALID' },
      { path: 'workflows[0].nodes[2].config.saveAs', code: 'INVALID' },
      { path: 'workflows[0].nodes[3].config.payload', code: 'INVALID' },
      { path: 'workflows[0].nodes[3].config.payload', code: 'UNKNOWN_REF' },
      { path: 'workflows[0].nodes[3].config.payload', code: 'DUPLICATE' },
    ]);
  });

  it('payload của field ref dùng tên <field>Id', () => {
    const schema = clone(shopSample);
    schema.workflows = [
      {
        id: 'wf',
        nodes: [
          { id: 'a', type: 'callApi', config: { entity: 'Order', op: 'create', payload: ['customerId={{values.c}}', 'total=5'] } },
          { id: 'b', type: 'callApi', config: { entity: 'Order', op: 'create', payload: ['customer={{values.c}}'] } },
        ],
        edges: [{ from: 'a', to: 'b' }],
      },
    ];
    expectErrors(schema, [{ path: 'workflows[0].nodes[1].config.payload', code: 'UNKNOWN_REF' }]);
  });

  it('cấu hình node mới sai: confirm, setVariable, delay, forEach, condition, showMessage', () => {
    const schema = withWorkflow([
      { id: 'a', type: 'confirm', config: {} },
      { id: 'b', type: 'setVariable', config: { name: '1x', mode: 'multiply' } },
      { id: 'c', type: 'setVariable', config: {} },
      { id: 'd', type: 'delay', config: { ms: 99999 } },
      { id: 'e', type: 'delay', config: {} },
      { id: 'f', type: 'forEach', config: { list: 'foo.bar' } },
      { id: 'g', type: 'condition', config: { source: 'cookies', operator: 'regex', value: 'x' } },
      { id: 'h', type: 'showMessage', config: { kind: 'fatal' } },
    ]);
    expectErrors(schema, [
      { path: 'workflows[0].nodes[0].config.text', code: 'REQUIRED' },
      { path: 'workflows[0].nodes[1].config.name', code: 'INVALID' },
      { path: 'workflows[0].nodes[1].config.mode', code: 'INVALID' },
      { path: 'workflows[0].nodes[2].config.name', code: 'REQUIRED' },
      { path: 'workflows[0].nodes[3].config.ms', code: 'INVALID' },
      { path: 'workflows[0].nodes[4].config.ms', code: 'INVALID' },
      { path: 'workflows[0].nodes[5].config.list', code: 'INVALID' },
      { path: 'workflows[0].nodes[6].config.source', code: 'INVALID' },
      { path: 'workflows[0].nodes[6].config.operator', code: 'INVALID' },
      { path: 'workflows[0].nodes[7].config.text', code: 'REQUIRED' },
      { path: 'workflows[0].nodes[7].config.kind', code: 'INVALID' },
    ]);
  });

  it('nhánh của cạnh phải hợp lệ với loại node', () => {
    const schema = withWorkflow(
      [
        { id: 'c', type: 'condition', config: { field: 'a', operator: 'eq', value: '1' } },
        { id: 'f', type: 'forEach', config: {} },
        { id: 'q', type: 'confirm', config: { text: '?' } },
        { id: 'm', type: 'showMessage', config: { text: 'x' } },
        { id: 'n', type: 'showMessage', config: { text: 'y' } },
      ],
      [
        { from: 'c', to: 'm', branch: 'body' },
        { from: 'f', to: 'm', branch: 'true' },
        { from: 'q', to: 'n' },
        { from: 'm', to: 'n', branch: 'true' },
      ],
    );
    expectErrors(schema, [
      { path: 'workflows[0].edges[0].branch', code: 'INVALID' },
      { path: 'workflows[0].edges[1].branch', code: 'INVALID' },
      { path: 'workflows[0].edges[2].branch', code: 'INVALID' },
      { path: 'workflows[0].edges[3].branch', code: 'INVALID' },
    ]);
  });

  it('{{...}}: gốc lạ, item/index ngoài vòng lặp, biến chưa gán', () => {
    const schema = withWorkflow(
      [
        { id: 'a', type: 'showMessage', config: { text: 'Chào {{user.name}}' } },
        { id: 'b', type: 'showMessage', config: { text: '{{item.name}} {{index}}' } },
        { id: 'c', type: 'showMessage', config: { text: 'Còn {{vars.missing}}' } },
        { id: 'd', type: 'setVariable', config: { name: 'ok', value: '1' } },
        { id: 'e', type: 'showMessage', config: { text: '{{vars.ok}} {{values.x}} {{result}} {{params.id}}' } },
      ],
      [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'd' }, { from: 'd', to: 'e' }],
    );
    expectErrors(schema, [
      { path: 'workflows[0].nodes[0].config.text', code: 'INVALID' },
      { path: 'workflows[0].nodes[1].config.text', code: 'INVALID' },
      { path: 'workflows[0].nodes[1].config.text', code: 'INVALID' },
      { path: 'workflows[0].nodes[2].config.text', code: 'UNKNOWN_REF' },
    ]);
  });

  it('item hợp lệ trong body của For each lồng nhau', () => {
    const schema = withWorkflow(
      [
        { id: 'f1', type: 'forEach', config: { list: 'values.a' } },
        { id: 'f2', type: 'forEach', config: { list: 'item.children' } },
        { id: 'm', type: 'showMessage', config: { text: '{{item}} {{index}}' } },
      ],
      [{ from: 'f1', to: 'f2', branch: 'body' }, { from: 'f2', to: 'm', branch: 'body' }],
    );
    expect(errorsOf(schema)).toEqual([]);
  });
});

describe('hook phía server của entity', () => {
  const withHook = (
    hooks: Record<string, string>,
    workflows: ProjectSchema['workflows'],
  ) => {
    const schema = clone(inventorySample);
    // bỏ sự kiện giao diện đang dùng workflow mẫu để chỉ còn workflow đang kiểm tra
    for (const page of schema.pages) {
      page.components = [];
      delete page.events;
    }
    schema.workflows = workflows;
    schema.entities[0].hooks = hooks;
    return schema;
  };
  const server = (id: string): ProjectSchema['workflows'][number] => ({
    id,
    nodes: [
      { id: 'a', type: 'condition', config: { field: 'quantity', operator: 'lt', value: '5' } },
      { id: 'b', type: 'callApi', config: { entity: 'Category', op: 'create', payload: ['title=Sắp hết {{values.name}}'] } },
    ],
    edges: [{ from: 'a', to: 'b', branch: 'true' }],
  });

  it('chấp nhận hook dùng node chạy được ở server', () => {
    const schema = withHook({ afterCreate: 'low', afterUpdate: 'low' }, [server('low')]);
    expect(errorsOf(schema)).toEqual([]);
  });

  it('hook dùng For each và Set variable với item/vars hợp lệ', () => {
    const schema = withHook({ afterDelete: 'sweep' }, [
      {
        id: 'sweep',
        nodes: [
          { id: 'l', type: 'callApi', config: { entity: 'Category', op: 'list' } },
          { id: 'f', type: 'forEach', config: {} },
          { id: 's', type: 'setVariable', config: { name: 'n', mode: 'add', value: '1' } },
          { id: 'u', type: 'callApi', config: { entity: 'Category', op: 'update', idSource: 'item', payload: ['title={{values.name}} #{{vars.n}}'] } },
        ],
        edges: [
          { from: 'l', to: 'f' },
          { from: 'f', to: 's', branch: 'body' },
          { from: 's', to: 'u' },
        ],
      },
    ]);
    expect(errorsOf(schema)).toEqual([]);
  });

  it('sự kiện lạ, workflow không tồn tại', () => {
    const schema = withHook({ afterUpdate: 'ghost', onCreate: 'low' }, [server('low')]);
    expectErrors(schema, [
      { path: 'entities[0].hooks.afterUpdate', code: 'UNKNOWN_REF' },
      { path: 'entities[0].hooks.onCreate', code: 'INVALID' },
    ]);
  });

  it('node chỉ chạy ở trình duyệt bị chặn (Navigate, Show message, Confirm, Delay)', () => {
    const schema = withHook({ afterCreate: 'ui' }, [
      {
        id: 'ui',
        nodes: [
          { id: 'a', type: 'navigate', config: { to: '/products' } },
          { id: 'b', type: 'showMessage', config: { text: 'x' } },
          { id: 'c', type: 'confirm', config: { text: '?' } },
          { id: 'd', type: 'delay', config: { ms: 1 } },
        ],
        edges: [],
      },
    ]);
    expectErrors(schema, [
      { path: 'workflows[0].nodes[0].type', code: 'INVALID' },
      { path: 'workflows[0].nodes[1].type', code: 'INVALID' },
      { path: 'workflows[0].nodes[2].type', code: 'INVALID' },
      { path: 'workflows[0].nodes[3].type', code: 'INVALID' },
    ]);
  });

  it('workflow hook không được dùng chung với sự kiện giao diện', () => {
    const schema = withHook({ afterCreate: 'low' }, [server('low')]);
    schema.pages[0].events = { onLoad: 'low' };
    expectErrors(schema, [{ path: 'entities[0].hooks.afterCreate', code: 'INVALID' }]);
    const viaComponent = withHook({ afterCreate: 'low' }, [server('low')]);
    viaComponent.pages[0].components = [
      { id: 'b', type: 'Button', props: {}, events: { onClick: 'low' } },
    ];
    expectErrors(viaComponent, [{ path: 'entities[0].hooks.afterCreate', code: 'INVALID' }]);
  });

  it('một workflow dùng cho nhiều sự kiện chỉ báo lỗi node một lần', () => {
    const schema = withHook({ afterCreate: 'ui', afterUpdate: 'ui' }, [
      { id: 'ui', nodes: [{ id: 'a', type: 'navigate', config: { to: '/x' } }], edges: [] },
    ]);
    expectErrors(schema, [{ path: 'workflows[0].nodes[0].type', code: 'INVALID' }]);
  });
});
