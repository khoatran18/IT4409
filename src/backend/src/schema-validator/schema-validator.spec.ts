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
  it('MySQL không cho unique trên field text, Postgres cho phép', () => {
    const schema = clone(inventorySample);
    schema.entities[0].fields.find((f) => f.name === 'description')!.unique =
      true;
    expect(errorsOf(schema)).toEqual([]);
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
