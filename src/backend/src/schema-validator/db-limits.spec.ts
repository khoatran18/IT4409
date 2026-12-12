import { createEmptyProject, type ProjectSchema } from '@codeflow/schema';
import { validateProject } from './index';
import { isValidIsoDate, LIMITS } from './db-limits';

function project(over: Partial<ProjectSchema> = {}): ProjectSchema {
  return { ...createEmptyProject('Kho hàng'), ...over };
}

const entity = (name: string, fields: ProjectSchema['entities'][number]['fields'] = []) => ({
  name,
  ownerOnly: false,
  fields,
});

const page = (route: string, title = 'Trang') => ({
  id: `p${route.replace(/\W/g, '_')}`,
  route,
  title,
  requireRole: [],
  components: [{ id: 't', type: 'Text', props: { content: 'x' } }],
});

const paths = (schema: ProjectSchema) =>
  validateProject(schema).errors.map((e) => `${e.path}:${e.code}`);

describe('ràng buộc theo database', () => {
  it('tên project, entity và field có độ dài tối đa', () => {
    expect(paths(project())).toEqual([]);
    const long = 'x'.repeat(LIMITS.projectName + 1);
    expect(paths(project({ meta: { name: long, version: 1, database: 'postgres' } }))).toContain(
      'meta.name:INVALID',
    );
    const longId = `A${'b'.repeat(LIMITS.identifier)}`;
    const errors = paths(
      project({ entities: [entity(longId, [{ name: longId, type: 'string' }])] }),
    );
    expect(errors).toEqual(
      expect.arrayContaining(['entities[0].name:INVALID', 'entities[0].fields[0].name:INVALID']),
    );
  });

  it('tên project tiếng Việt và ký tự lạ vẫn hợp lệ (generator tự escape)', () => {
    const meta = { name: 'Quản lý "kho" <b> {x} ${y}', version: 1, database: 'postgres' as const };
    expect(paths(project({ meta }))).toEqual([]);
  });

  it('entity trùng module hoặc route có sẵn của app sinh ra', () => {
    for (const name of ['Auth', 'Users', 'Health']) {
      expect(paths(project({ entities: [entity(name)] }))).toContain('entities[0].name:INVALID');
    }
  });

  it('hai entity cùng route số nhiều (Bus và Buse đều ra buses)', () => {
    expect(paths(project({ entities: [entity('Bus'), entity('Buse')] }))).toContain(
      'entities[1].name:DUPLICATE',
    );
  });

  it('field trùng thuộc tính có sẵn của object JS, boolean không unique', () => {
    const errors = paths(
      project({
        entities: [
          entity('A', [
            { name: 'constructor', type: 'string' },
            { name: 'flag', type: 'boolean', unique: true },
          ]),
        ],
      }),
    );
    expect(errors).toEqual(
      expect.arrayContaining(['entities[0].fields[0].name:INVALID', 'entities[0].fields[1].unique:INVALID']),
    );
  });

  it('giá trị mặc định và lựa chọn enum không vượt cột của DB', () => {
    const errors = paths(
      project({
        entities: [
          entity('A', [
            { name: 's', type: 'string', default: 'x'.repeat(LIMITS.string + 1) },
            { name: 'e', type: 'enum', options: ['x'.repeat(LIMITS.string + 1)] },
          ]),
        ],
      }),
    );
    expect(errors).toEqual(
      expect.arrayContaining(['entities[0].fields[0].default:INVALID', 'entities[0].fields[1].options[0]:INVALID']),
    );
  });

  it('route page chỉ gồm ký tự an toàn và không trùng route cố định của app', () => {
    for (const route of ['/a b', '/a"b', '/login', '/users', '/register', '/account/password']) {
      expect(paths(project({ pages: [page(route)] }))).toContain('pages[0].route:INVALID');
    }
    expect(paths(project({ pages: [page('/bao-cao/:id')] }))).toContain('pages[0].route:REQUIRED');
    expect(paths(project({ pages: [{ ...page('/'), components: [] }, page('/bao-cao/:id')] }))).toEqual([]);
  });

  it('tiêu đề page có độ dài tối đa', () => {
    expect(paths(project({ pages: [page('/a', 'x'.repeat(LIMITS.pageTitle + 1))] }))).toContain(
      'pages[0].title:INVALID',
    );
  });

  it('tên entity, field, role có dấu tiếng Việt bị từ chối với đường dẫn lỗi rõ ràng', () => {
    const errors = validateProject({
      ...project(),
      entities: [{ name: 'Sản phẩm', ownerOnly: false, fields: [{ name: 'giá', type: 'number' }] }],
    } as unknown as ProjectSchema).errors.map((e) => e.path)
    expect(errors).toEqual(
      expect.arrayContaining(['entities[0].name', 'entities[0].fields[0].name']),
    );
    expect(paths(project({ roles: ['quản_lý'] }))).toContain('roles[0]:INVALID');
  });

  it('dữ liệu có dấu (tên project, tiêu đề page, mặc định, enum) vẫn hợp lệ', () => {
    const schema = project({
      meta: { name: 'Quản lý kho hàng', version: 1, database: 'postgres' },
      entities: [
        entity('Product', [
          { name: 'status', type: 'enum', options: ['Còn hàng', 'Hết hàng'], default: 'Còn hàng' },
          { name: 'note', type: 'string', default: 'Ghi chú mặc định' },
        ]),
      ],
      pages: [page('/bao-cao', 'Báo cáo tháng')],
    });
    expect(paths(schema)).toEqual([]);
  });

  it('isValidIsoDate: có thật trong lịch và năm trong giới hạn của DB', () => {
    expect(isValidIsoDate('2026-02-28')).toBe(true);
    expect(isValidIsoDate('2026-02-31')).toBe(false);
    expect(isValidIsoDate('0999-01-01')).toBe(false);
    expect(isValidIsoDate('2026-1-1')).toBe(false);
  });
});
