// [CodeFlow · backend Studio · bộ sinh code (tạo ra UserApp)]
// Bộ kiểm tra Project Schema hai mức: validateDraft (lúc lưu, đúng kiểu) và checkProject (lúc
// Generate, đủ thông tin). Trả lỗi và cảnh báo kèm đường dẫn để Studio hiện đúng chỗ.

import {
  ENTITY_HOOKS,
  PAGE_EVENTS,
  projectDraftSchema,
  resolveMiddleware,
  SERVER_NODE_TYPES,
  type ComponentNode,
  type Entity,
  type Field,
  type ProjectSchema,
  unknownValueRefs,
} from '@codeflow/schema';
import { kebabCase, pascalCase } from '../generator/helpers/case';
import {
  CHART_TYPES,
  COMPONENT_REGISTRY,
  GROUPABLE_TYPES,
  RESERVED_ENTITY_NAMES,
  RESERVED_FIELD_NAMES,
  STAT_METRICS,
  SYSTEM_FIELDS,
} from './component-registry';
import {
  acceptsFieldText,
  entityRoutes,
  isValidIsoDate,
  isPageRoute,
  LIMITS,
  normalizeRoute,
  RESERVED_ROUTES,
  SCHEMA_BUDGET,
} from './db-limits';
import { checkDraft, sessionSeconds } from './draft-checks';
import { checkSchemaBudget } from './schema-budget';
import { unreachableWorkflowNodes } from './workflow-graph';
import {
  checkGeneratedNames,
  checkRequiredRelations,
} from './generated-checks';
import { checkWorkflowNodes } from './workflow-checks';

export type IssueCode = 'REQUIRED' | 'UNKNOWN_REF' | 'DUPLICATE' | 'INVALID';

export interface SchemaIssue {
  path: string;
  code: IssueCode;
  message: string;
}

export interface ValidationReport {
  valid: boolean;
  errors: SchemaIssue[];
  warnings: SchemaIssue[];
}

/** Ghép đường dẫn dạng `pages[0].components[1].props.entity` */
export function joinPath(segments: ReadonlyArray<PropertyKey>): string {
  return segments.reduce<string>((acc, seg) => {
    if (typeof seg === 'number') return `${acc}[${seg}]`;
    const key = String(seg);
    return acc ? `${acc}.${key}` : key;
  }, '');
}

const ROLE_PATTERN = /^[A-Za-z][A-Za-z0-9_-]*$/;

class Collector {
  readonly errors: SchemaIssue[] = [];
  readonly warnings: SchemaIssue[] = [];

  error(path: string, code: IssueCode, message: string) {
    this.errors.push({ path, code, message });
  }

  warn(path: string, code: IssueCode, message: string) {
    this.warnings.push({ path, code, message });
  }
}

/** Kiểm tra cấu trúc bằng Zod; lỗi trả về cùng dạng với kiểm tra nghiệp vụ. */
export function parseProject(
  input: unknown,
): { schema: ProjectSchema } | { errors: SchemaIssue[] } {
  const issue = checkSchemaBudget(input);
  if (issue) return { errors: [issue] };
  const result = projectDraftSchema.safeParse(input, { reportInput: true });
  if (result.success) return { schema: result.data };
  return {
    errors: result.error.issues.flatMap<SchemaIssue>((issue) => {
      if (issue.code === 'unrecognized_keys')
        return issue.keys.map((key) => ({
          path: joinPath([...issue.path, key]),
          code: 'INVALID',
          message: 'Thuộc tính này không được hỗ trợ',
        }));
      const missing =
        issue.code === 'invalid_type' && issue.input === undefined;
      return [
        {
          path: joinPath(issue.path),
          code: missing ? 'REQUIRED' : 'INVALID',
          message: missing
            ? 'Chưa điền thông tin'
            : zodMessage(issue.code, issue.message),
        },
      ];
    }),
  };
}

function zodMessage(code: string, message: string): string {
  if (code === 'invalid_type' || code === 'invalid_union')
    return 'Dữ liệu sai kiểu';
  if (code === 'invalid_value') return 'Giá trị này không được hỗ trợ';
  if (code === 'too_small') return 'Giá trị quá nhỏ hoặc chưa được điền';
  if (code === 'too_big') return 'Giá trị vượt giới hạn';
  if (code === 'invalid_format' && !message.startsWith('Invalid'))
    return message;
  return 'Giá trị sai định dạng';
}

export function validateDraft(
  input: unknown,
): { schema: ProjectSchema } | { errors: SchemaIssue[] } {
  const parsed = parseProject(input);
  if ('errors' in parsed) return parsed;
  const errors = checkDraft(parsed.schema);
  return errors.length ? { errors } : parsed;
}

/** Kiểm tra đầy đủ trước khi sinh ứng dụng. */
export function checkProject(schema: ProjectSchema): ValidationReport {
  const { valid, errors, warnings } = validateProject(schema);
  return { valid, errors, warnings };
}

function checkParsedProject(schema: ProjectSchema): ValidationReport {
  const out = new Collector();

  if (
    schema.meta.name.length <= LIMITS.projectName &&
    !usableProjectSlug(schema.meta.name)
  ) {
    out.error(
      'meta.name',
      'INVALID',
      'Tên dự án cần có chữ và dùng được làm tên ứng dụng',
    );
  }

  const roles = new Set(['admin', 'user', ...schema.roles]);
  checkRoles(schema, out);
  checkEntities(schema.entities, out);
  checkRelations(schema.entities, out);
  checkDatabase(schema, out);
  checkPermissions(schema, roles, out);
  checkPages(schema, roles, out);
  checkHooks(schema, out);
  checkWorkflows(schema, out);
  checkMiddleware(schema, out);
  checkGeneratedNames(schema, out);
  checkRequiredRelations(schema, out);
  if (!schema.entities.length && !schema.pages.length)
    out.warn(
      'pages',
      'REQUIRED',
      'Thêm trang hoặc bảng dữ liệu để có nội dung khi mở ứng dụng',
    );
  const existing = new Set(
    out.errors.map(({ path, code }) => `${path}:${code}`),
  );
  for (const issue of checkDraft(schema)) {
    if (!existing.has(`${issue.path}:${issue.code}`))
      out.error(issue.path, issue.code, issue.message);
  }

  return {
    valid: out.errors.length === 0,
    errors: out.errors,
    warnings: out.warnings,
  };
}

function usableProjectSlug(name: string): boolean {
  const slug = kebabCase(name);
  // Compose đọc tên ở dạng YAML trước khi kiểm tra định dạng tên ứng dụng.
  const yamlScalar =
    /^(?:[0-9]+(?:e-?[0-9]+)?|0x[0-9a-f]+|0o[0-7]+|0b[01]+|true|false|null)$/;
  return slug !== '' && !yamlScalar.test(slug);
}

function checkRoles(schema: ProjectSchema, out: Collector) {
  const seen = new Set<string>();
  schema.roles.forEach((role, i) => {
    const path = `roles[${i}]`;
    if (!ROLE_PATTERN.test(role)) {
      out.error(
        path,
        'INVALID',
        `Tên role "${role}" chỉ gồm chữ, số, '_' hoặc '-'`,
      );
    }
    if (seen.has(role)) out.error(path, 'DUPLICATE', `Role "${role}" bị trùng`);
    seen.add(role);
  });
}

function checkEntities(entities: Entity[], out: Collector) {
  const seen = new Map<string, string>();
  entities.forEach((entity, i) => {
    const base = `entities[${i}]`;
    const key =
      entity.name.length <= LIMITS.identifier
        ? kebabCase(entity.name)
        : entity.name;
    if (seen.has(key)) {
      out.error(
        `${base}.name`,
        'DUPLICATE',
        `Entity "${entity.name}" trùng với "${seen.get(key)}"`,
      );
    }
    seen.set(key, entity.name);
    if ((RESERVED_ENTITY_NAMES as readonly string[]).includes(entity.name)) {
      out.error(
        `${base}.name`,
        'INVALID',
        `Tên entity "${entity.name}" đã dành riêng cho hệ thống`,
      );
    }
    if (entity.fields.length === 0) {
      out.warn(
        `${base}.fields`,
        'REQUIRED',
        `Entity "${entity.name}" chưa có field nào`,
      );
    }
    entity.fields.forEach((field, j) =>
      checkField(field, `${base}.fields[${j}]`, out),
    );
    const names = new Map<string, number>();
    entity.fields.forEach((field, j) => {
      const lower = field.name.toLowerCase();
      if (names.has(lower)) {
        out.error(
          `${base}.fields[${j}].name`,
          'DUPLICATE',
          `Field "${field.name}" bị trùng trong ${entity.name}`,
        );
      }
      names.set(lower, j);
    });
  });
}

/**
 * Quan hệ nhiều-một. Tự tham chiếu (Category.parent -> Category) được phép nhưng phải không bắt buộc,
 * vì bản ghi đầu tiên chưa có bản ghi nào để trỏ tới.
 */
function checkRelations(entities: Entity[], out: Collector) {
  const byName = new Map(entities.map((e) => [e.name, e]));
  entities.forEach((entity, i) => {
    const base = `entities[${i}]`;
    const names = new Set(entity.fields.map((f) => f.name.toLowerCase()));

    if (entity.displayField !== undefined && entity.displayField !== 'id') {
      const display = entity.fields.find((f) => f.name === entity.displayField);
      if (!display || display.type === 'ref') {
        out.error(
          `${base}.displayField`,
          'INVALID',
          `displayField "${entity.displayField}" phải là field thường của ${entity.name}`,
        );
      }
    }

    entity.fields.forEach((field, j) => {
      const path = `${base}.fields[${j}]`;
      if (field.type !== 'ref') {
        if (field.entity !== undefined) {
          out.warn(
            `${path}.entity`,
            'INVALID',
            `Field ${field.type} không dùng entity`,
          );
        }
        return;
      }
      const target = field.entity;
      if (!target) {
        out.error(`${path}.entity`, 'REQUIRED', 'Chọn bảng được liên kết');
        return;
      }
      if ((RESERVED_ENTITY_NAMES as readonly string[]).includes(target)) {
        out.error(
          `${path}.entity`,
          'INVALID',
          `Không thể tham chiếu tới "${target}" của hệ thống`,
        );
      } else if (!byName.has(target)) {
        out.error(
          `${path}.entity`,
          'UNKNOWN_REF',
          `Entity "${target}" không tồn tại`,
        );
      } else if (target === entity.name && field.required) {
        out.error(
          `${path}.required`,
          'INVALID',
          `Field tự tham chiếu "${field.name}" không được bắt buộc`,
        );
      }
      if (field.unique) {
        out.error(`${path}.unique`, 'INVALID', 'Field ref không hỗ trợ unique');
      }
      if (field.default !== undefined) {
        out.error(
          `${path}.default`,
          'INVALID',
          'Field ref không có giá trị mặc định',
        );
      }
      if (names.has(`${field.name}Id`.toLowerCase())) {
        out.error(
          `${path}.name`,
          'DUPLICATE',
          `Cột khóa ngoại "${field.name}Id" trùng với một field khác của ${entity.name}`,
        );
      }
    });
  });
}

/** Giới hạn riêng của từng loại DB */
function checkDatabase(schema: ProjectSchema, out: Collector) {
  if (schema.meta.database !== 'mysql') return;
  schema.entities.forEach((entity, i) => {
    entity.fields.forEach((field, j) => {
      if (field.type === 'text' && field.unique) {
        out.error(
          `entities[${i}].fields[${j}].unique`,
          'INVALID',
          'MySQL không đặt unique được cho field text, hãy dùng kiểu string',
        );
      }
    });
  });
}

function checkField(field: Field, path: string, out: Collector) {
  if ((RESERVED_FIELD_NAMES as readonly string[]).includes(field.name)) {
    out.error(
      `${path}.name`,
      'INVALID',
      `Field "${field.name}" do hệ thống quản lý, hãy đổi tên`,
    );
  }

  if (
    field.type === 'date' &&
    typeof field.default === 'string' &&
    isValidIsoDate(field.default)
  )
    out.error(
      `${path}.default`,
      'INVALID',
      'Ứng dụng chưa hỗ trợ ngày mặc định. Hãy bỏ giá trị này',
    );
  if (
    field.required &&
    (field.type === 'string' || field.type === 'text') &&
    field.default === ''
  )
    out.error(
      `${path}.default`,
      'INVALID',
      'Giá trị mặc định của trường bắt buộc không được để trống',
    );

  if (field.type === 'enum') {
    const options = field.options ?? [];
    if (options.length === 0) {
      out.error(
        `${path}.options`,
        'REQUIRED',
        `Field enum "${field.name}" cần ít nhất một lựa chọn`,
      );
    }
    options.forEach((option, k) => {
      if (option.trim() === '') {
        out.error(
          `${path}.options[${k}]`,
          'INVALID',
          'Lựa chọn không được để trống',
        );
      } else if (options.indexOf(option) !== k) {
        out.error(
          `${path}.options[${k}]`,
          'DUPLICATE',
          `Lựa chọn "${option}" bị trùng`,
        );
      }
    });
    if (typeof field.default === 'string' && !options.includes(field.default)) {
      out.error(
        `${path}.default`,
        'INVALID',
        `Giá trị mặc định "${field.default}" không nằm trong options`,
      );
    }
  } else if (field.options?.length) {
    out.warn(
      `${path}.options`,
      'INVALID',
      `Field ${field.type} không dùng options`,
    );
  }

  if (
    field.default !== undefined &&
    field.type !== 'enum' &&
    field.type !== 'ref'
  ) {
    const expected =
      field.type === 'number' || field.type === 'boolean'
        ? field.type
        : 'string';
    if (typeof field.default !== expected) {
      out.error(
        `${path}.default`,
        'INVALID',
        `Giá trị mặc định của field ${field.type} phải là ${expected}`,
      );
    }
  }
}

function checkPermissions(
  schema: ProjectSchema,
  roles: Set<string>,
  out: Collector,
) {
  const entityNames = new Set(schema.entities.map((e) => e.name));
  for (const [entity, byRole] of Object.entries(schema.permissions)) {
    if (!entityNames.has(entity)) {
      out.error(
        `permissions.${entity}`,
        'UNKNOWN_REF',
        `Entity "${entity}" không tồn tại`,
      );
      continue;
    }
    if (byRole.admin !== undefined && byRole.admin !== 'CRUD')
      out.error(
        `permissions.${entity}.admin`,
        'INVALID',
        'Quản trị viên luôn có đủ quyền',
      );
    for (const role of Object.keys(byRole)) {
      if (!roles.has(role)) {
        out.error(
          `permissions.${entity}.${role}`,
          'UNKNOWN_REF',
          `Role "${role}" không tồn tại`,
        );
      }
    }
    // ownerOnly: role chỉ thấy bản ghi do chính mình tạo, nên có R mà không có C thì danh sách luôn rỗng
    if (schema.entities.find((e) => e.name === entity)?.ownerOnly) {
      for (const [role, perm] of Object.entries(byRole)) {
        if (role !== 'admin' && roles.has(role) && perm?.includes('R') && !perm.includes('C')) {
          out.warn(
            `permissions.${entity}.${role}`,
            'INVALID',
            `Role "${role}" chỉ xem được bản ghi do chính mình tạo nhưng không có quyền tạo (C), nên danh sách ${entity} luôn rỗng`,
          );
        }
      }
    }
  }
}

function checkPages(schema: ProjectSchema, roles: Set<string>, out: Collector) {
  const entities = new Map(schema.entities.map((e) => [e.name, e]));
  const workflowIds = new Set(schema.workflows.map((w) => w.id));
  const pageIds = new Set<string>();
  const routes = new Set<string>();
  const componentIds = new Set<string>();

  schema.pages.forEach((page, i) => {
    const base = `pages[${i}]`;
    if (pageIds.has(page.id))
      out.error(`${base}.id`, 'DUPLICATE', `Page id "${page.id}" bị trùng`);
    pageIds.add(page.id);
    const normalizedRoute = normalizeRoute(page.route);
    if (routes.has(normalizedRoute))
      out.error(`${base}.route`, 'DUPLICATE', `Route "${page.route}" bị trùng`);
    routes.add(normalizedRoute);
    // Route của trang entity (danh sách, thêm, chi tiết, sửa) do app sinh ra chiếm trước, trang tùy biến trùng sẽ không bao giờ hiện
    if (
      schema.entities.some(({ name }) =>
        entityRoutes(name).some((route) => normalizeRoute(route) === normalizedRoute),
      )
    ) {
      out.warn(
        `${base}.route`,
        'DUPLICATE',
        `Route "${page.route}" trùng trang tự sinh của entity nên trang này sẽ không hiện, hãy đổi route`,
      );
    }
    if (
      page.route.length <= LIMITS.pageRoute &&
      page.id.length <= SCHEMA_BUDGET.id
    ) {
      const pageName = pascalCase(page.route) || pascalCase(page.id);
      if (/^[0-9]/.test(pageName))
        out.error(`${base}.route`, 'INVALID', 'Đặt đường dẫn bắt đầu bằng chữ');
    }
    if (i === 0 && page.route.split('/').some((part) => part.startsWith(':')))
      out.error(
        `${base}.route`,
        'REQUIRED',
        'Đặt một trang có đường dẫn cố định ở đầu danh sách',
      );
    page.requireRole.forEach((role, k) => {
      if (!roles.has(role)) {
        out.error(
          `${base}.requireRole[${k}]`,
          'UNKNOWN_REF',
          `Role "${role}" không tồn tại`,
        );
      }
    });
    if (page.components.length === 0) {
      out.warn(
        `${base}.components`,
        'REQUIRED',
        `Trang "${page.title}" chưa có component nào`,
      );
    }
    for (const [event, workflowId] of Object.entries(page.events ?? {})) {
      if (!(PAGE_EVENTS as readonly string[]).includes(event)) {
        out.error(
          `${base}.events.${event}`,
          'INVALID',
          `Sự kiện trang "${event}" không được hỗ trợ, dùng: ${PAGE_EVENTS.join(', ')}`,
        );
      } else if (!workflowId) {
        out.error(
          `${base}.events.${event}`,
          'REQUIRED',
          'Chọn quy trình cho sự kiện',
        );
      } else if (!workflowIds.has(workflowId)) {
        out.error(
          `${base}.events.${event}`,
          'UNKNOWN_REF',
          `Workflow "${workflowId}" không tồn tại`,
        );
      }
    }
    const ctx: ComponentContext = {
      entities,
      workflowIds,
      componentIds,
      out,
      route: page.route,
    };
    page.components.forEach((node, k) =>
      checkComponent(node, `${base}.components[${k}]`, ctx),
    );
  });
}

interface ComponentContext {
  entities: Map<string, Entity>;
  workflowIds: Set<string>;
  componentIds: Set<string>;
  out: Collector;
  route: string;
}

const describeValue = (value: unknown): string =>
  typeof value === 'string' ? value : 'không hợp lệ';

function isBlank(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

function checkComponent(
  node: ComponentNode,
  path: string,
  ctx: ComponentContext,
) {
  const { out } = ctx;
  if (ctx.componentIds.has(node.id)) {
    out.error(`${path}.id`, 'DUPLICATE', `Component id "${node.id}" bị trùng`);
  }
  ctx.componentIds.add(node.id);

  const rule = Object.hasOwn(COMPONENT_REGISTRY, node.type)
    ? COMPONENT_REGISTRY[node.type]
    : undefined;
  if (!rule) {
    out.error(
      `${path}.type`,
      'UNKNOWN_REF',
      `Component "${node.type}" không có trong registry`,
    );
  } else {
    for (const prop of rule.required ?? []) {
      if (isBlank(node.props[prop])) {
        out.error(
          `${path}.props.${prop}`,
          'REQUIRED',
          `Chưa cấu hình ${prop} cho ${node.type}`,
        );
      }
    }
    if (rule.oneOf && rule.oneOf.every((prop) => isBlank(node.props[prop]))) {
      out.error(
        `${path}.props.${rule.oneOf[0]}`,
        'REQUIRED',
        `${node.type} cần một trong: ${rule.oneOf.join(', ')}`,
      );
    }
    if (
      node.type === 'Select' &&
      !isBlank(node.props.options) &&
      !isBlank(node.props.entity)
    )
      out.error(
        `${path}.props.options`,
        'INVALID',
        'Chọn danh sách hoặc bảng dữ liệu',
      );
    if (
      node.type === 'Form' &&
      node.props.mode === 'edit' &&
      !ctx.route.split('/').includes(':id')
    )
      out.error(
        `${path}.props.mode`,
        'INVALID',
        'Trang chứa biểu mẫu sửa cần có :id trong đường dẫn',
      );
    for (const prop of rule.entityProps ?? []) {
      const value = node.props[prop];
      if (isBlank(value)) continue;
      if (typeof value !== 'string' || !ctx.entities.has(value)) {
        out.error(
          `${path}.props.${prop}`,
          'UNKNOWN_REF',
          `Entity "${describeValue(value)}" không tồn tại`,
        );
      }
    }
    if (node.type === 'Table') {
      checkColumns(node, path, ctx);
      checkTableFilters(node, path, ctx);
    }
    if (node.type === 'Stat') checkStat(node, path, ctx);
    if (node.type === 'Chart') checkChart(node, path, ctx);
  }

  for (const [event, workflowId] of Object.entries(node.events ?? {})) {
    if (!workflowId) {
      out.error(
        `${path}.events.${event}`,
        'REQUIRED',
        'Chọn quy trình cho sự kiện',
      );
    } else if (!ctx.workflowIds.has(workflowId)) {
      out.error(
        `${path}.events.${event}`,
        'UNKNOWN_REF',
        `Workflow "${workflowId}" không tồn tại`,
      );
    }
  }
  node.children?.forEach((child, i) =>
    checkComponent(child, `${path}.children[${i}]`, ctx),
  );
}

function checkColumns(
  node: ComponentNode,
  path: string,
  ctx: ComponentContext,
) {
  const entityName = node.props.entity;
  const columns = node.props.columns;
  if (typeof entityName !== 'string' || !Array.isArray(columns)) return;
  const entity = ctx.entities.get(entityName);
  if (!entity) return;
  const known = new Set<string>([
    ...SYSTEM_FIELDS,
    ...entity.fields.map((f) => f.name),
  ]);
  columns.forEach((column, i) => {
    if (typeof column !== 'string' || !known.has(column)) {
      ctx.out.error(
        `${path}.props.columns[${i}]`,
        'UNKNOWN_REF',
        `Field "${describeValue(column)}" không có trong ${entityName}`,
      );
    }
  });
}

/** Field lọc được: field khai báo (kể cả ref) cùng cột thời gian; field ref lọc theo `<tên>Id` ở API */
function filterableFields(entity: Entity) {
  return new Map<string, Field['type']>([
    ...entity.fields.map((f) => [f.name, f.type] as const),
    ['createdAt', 'date'],
    ['updatedAt', 'date'],
  ]);
}

/** Bộ lọc cột của Table: `filterFields` là danh sách tên field, mỗi field phải lọc được */
function checkTableFilters(
  node: ComponentNode,
  path: string,
  ctx: ComponentContext,
) {
  const names = node.props.filterFields;
  if (names === undefined) return;
  if (!Array.isArray(names)) {
    ctx.out.error(
      `${path}.props.filterFields`,
      'INVALID',
      'filterFields phải là danh sách tên field',
    );
    return;
  }
  const entity =
    typeof node.props.entity === 'string'
      ? ctx.entities.get(node.props.entity)
      : undefined;
  if (!entity) return;
  const known = filterableFields(entity);
  const seen = new Set<string>();
  names.forEach((name, i) => {
    const at = `${path}.props.filterFields[${i}]`;
    if (typeof name !== 'string' || !known.has(name)) {
      ctx.out.error(
        at,
        'UNKNOWN_REF',
        `Field "${describeValue(name)}" không có trong ${entity.name}`,
      );
    } else if (seen.has(name)) {
      ctx.out.error(
        at,
        'DUPLICATE',
        `Field "${name}" bị lặp trong filterFields`,
      );
    }
    seen.add(describeValue(name));
  });
}

/**
 * Thẻ thống kê: `metric` mặc định count; sum/avg/min/max cần `field` kiểu number;
 * `filterField` và `filterValue` đi cùng nhau để thêm một điều kiện lọc.
 */
function checkStat(node: ComponentNode, path: string, ctx: ComponentContext) {
  const { out } = ctx;
  const { metric = 'count', field, filterField, filterValue } = node.props;
  if (
    typeof metric !== 'string' ||
    !(STAT_METRICS as readonly string[]).includes(metric)
  ) {
    out.error(
      `${path}.props.metric`,
      'INVALID',
      `metric phải là một trong: ${STAT_METRICS.join(', ')}`,
    );
    return;
  }
  const entity =
    typeof node.props.entity === 'string'
      ? ctx.entities.get(node.props.entity)
      : undefined;
  if (!entity) return;

  if (metric !== 'count') {
    if (isBlank(field)) {
      out.error(
        `${path}.props.field`,
        'REQUIRED',
        `Thống kê ${metric} cần chọn field kiểu number`,
      );
    } else if (
      !entity.fields.some((f) => f.name === field && f.type === 'number')
    ) {
      out.error(
        `${path}.props.field`,
        'INVALID',
        `Field "${describeValue(field)}" không phải kiểu number của ${entity.name}`,
      );
    }
  }

  if (isBlank(filterField) !== isBlank(filterValue)) {
    out.error(
      `${path}.props.${isBlank(filterField) ? 'filterField' : 'filterValue'}`,
      'REQUIRED',
      'filterField và filterValue phải đi cùng nhau',
    );
  } else if (!isBlank(filterField)) {
    const type =
      typeof filterField === 'string'
        ? filterableFields(entity).get(filterField)
        : undefined;
    if (!type) {
      out.error(
        `${path}.props.filterField`,
        'UNKNOWN_REF',
        `Field "${describeValue(filterField)}" không có trong ${entity.name}`,
      );
    } else if (
      typeof filterValue === 'string' &&
      !acceptsFieldText(
        type,
        filterValue,
        entity.fields.find((f) => f.name === filterField)?.options,
      )
    ) {
      out.error(
        `${path}.props.filterValue`,
        'INVALID',
        'Nhập giá trị lọc phù hợp với trường đã chọn',
      );
    }
  }
}

/**
 * Biểu đồ: dùng lại luật metric/field/filter của `Stat`, thêm `groupBy` (field enum, ref, boolean, string hoặc date)
 * và `chartType` (bar, pie, line).
 */
function checkChart(node: ComponentNode, path: string, ctx: ComponentContext) {
  const { out } = ctx;
  checkStat(node, path, ctx);
  const { chartType = 'bar', groupBy } = node.props;
  if (
    typeof chartType !== 'string' ||
    !(CHART_TYPES as readonly string[]).includes(chartType)
  ) {
    out.error(
      `${path}.props.chartType`,
      'INVALID',
      `chartType phải là một trong: ${CHART_TYPES.join(', ')}`,
    );
  }
  const entity =
    typeof node.props.entity === 'string'
      ? ctx.entities.get(node.props.entity)
      : undefined;
  if (!entity || isBlank(groupBy)) return;
  const by = entity.fields.find((f) => f.name === groupBy);
  if (!by) {
    out.error(
      `${path}.props.groupBy`,
      'UNKNOWN_REF',
      `Field "${describeValue(groupBy)}" không có trong ${entity.name}`,
    );
  } else if (!(GROUPABLE_TYPES as readonly string[]).includes(by.type)) {
    out.error(
      `${path}.props.groupBy`,
      'INVALID',
      `Không gom nhóm được theo field ${by.type} "${by.name}", dùng: ${GROUPABLE_TYPES.join(', ')}`,
    );
  }
}

function checkWorkflows(schema: ProjectSchema, out: Collector) {
  const ids = new Set<string>();
  const hooks = new Set(
    schema.entities.flatMap((entity) => Object.values(entity.hooks ?? {})),
  );
  const used = clientWorkflowIds(schema);
  const routes = [
    ...schema.pages.map(({ route }) => route),
    ...schema.entities.flatMap(({ name }) => entityRoutes(name)),
    ...RESERVED_ROUTES.filter(
      (route) => route !== '/register' || schema.auth.allowSelfRegister,
    ),
  ];
  const validRoutes = routes.filter(isPageRoute);
  const exactTargets = new Set(
    validRoutes
      .filter((route) => !route.split('/').some((part) => part.startsWith(':')))
      .map((route) => route.toLowerCase()),
  );
  if (schema.pages.length || schema.entities.length) exactTargets.add('/');
  const parameterTargets = validRoutes
    .filter((route) => route.split('/').some((part) => part.startsWith(':')))
    .map(
      (route) =>
        new RegExp(
          '^' +
            route
              .split('/')
              .map((part) =>
                part.startsWith(':') ? '[^/]+' : part.replaceAll('.', '\\.'),
              )
              .join('/') +
            '$',
          'i',
        ),
    );
  schema.workflows.forEach((workflow, i) => {
    const base = `workflows[${i}]`;
    const before = out.errors.length;
    if (ids.has(workflow.id))
      out.error(
        `${base}.id`,
        'DUPLICATE',
        `Workflow id "${workflow.id}" bị trùng`,
      );
    ids.add(workflow.id);

    const nodeIds = new Set<string>();
    workflow.nodes.forEach((node, k) => {
      if (nodeIds.has(node.id))
        out.error(
          `${base}.nodes[${k}].id`,
          'DUPLICATE',
          `Node id "${node.id}" bị trùng`,
        );
      nodeIds.add(node.id);
    });
    workflow.edges.forEach((edge, k) => {
      for (const end of ['from', 'to'] as const) {
        if (!nodeIds.has(edge[end])) {
          out.error(
            `${base}.edges[${k}].${end}`,
            'UNKNOWN_REF',
            `Node "${edge[end]}" không tồn tại`,
          );
        }
      }
    });
    checkWorkflowNodes(workflow, base, schema, out);
    // Tên values gõ nhầm chạy ra chuỗi rỗng mà không báo lỗi, nên cảnh báo khi không nơi nào gắn workflow cung cấp tên đó
    const nodeIndexes = new Map(workflow.nodes.map((node, index) => [node.id, index]));
    for (const ref of unknownValueRefs(schema, workflow)) {
      out.warn(
        `${base}.nodes[${nodeIndexes.get(ref.nodeId) ?? 0}].config.${ref.prop}`,
        'UNKNOWN_REF',
        `values.${ref.name} chưa có nơi nào cung cấp: không có ô nhập đặt bindField "${ref.name}" trên trang dùng workflow này (hoặc không phải field của entity)`,
      );
    }
    if (used.has(workflow.id) || hooks.has(workflow.id)) {
      if (!workflow.nodes.length)
        out.error(
          `${base}.nodes`,
          'REQUIRED',
          'Thêm ít nhất một bước cho quy trình đang dùng',
        );
    } else {
      out.warn(base, 'REQUIRED', 'Quy trình chưa được dùng');
    }
    if (
      before !== out.errors.length ||
      workflow.nodes.length > SCHEMA_BUDGET.nodes ||
      out.errors.some(({ path }) => path.startsWith(`${base}.`))
    )
      return;

    for (const nodeIndex of unreachableWorkflowNodes(workflow))
      out.warn(
        `${base}.nodes[${nodeIndex}]`,
        'REQUIRED',
        'Bước chưa nối với điểm bắt đầu và sẽ không chạy',
      );
    if (hooks.has(workflow.id)) return;
    for (const [j, node] of workflow.nodes.entries()) {
      if (node.type !== 'navigate') continue;
      const path = `${base}.nodes[${j}].config.to`;
      const to = node.config.to;
      if (typeof to !== 'string' || !to)
        out.error(path, 'REQUIRED', 'Chọn trang cần mở');
      else if (
        to.includes(':') ||
        !(
          exactTargets.has(to.toLowerCase()) ||
          parameterTargets.some((pattern) => pattern.test(to))
        )
      )
        out.error(path, 'UNKNOWN_REF', 'Đường dẫn này không mở được trang nào');
    }
  });
}

/** Id các workflow đang gắn vào sự kiện của component hoặc của trang (chạy ở trình duyệt). */
function clientWorkflowIds(schema: ProjectSchema): Set<string> {
  const ids = new Set<string>();
  const visit = (node: ComponentNode) => {
    for (const id of Object.values(node.events ?? {})) ids.add(id);
    node.children?.forEach(visit);
  };
  for (const page of schema.pages) {
    for (const id of Object.values(page.events ?? {})) ids.add(id);
    page.components.forEach(visit);
  }
  return ids;
}

/**
 * Hook phía server của entity: sự kiện hợp lệ, workflow tồn tại, chỉ dùng node chạy được ở server
 * (Call API, Condition, Set variable, For each) và không dùng chung với sự kiện của giao diện.
 */
function checkHooks(schema: ProjectSchema, out: Collector) {
  const workflows = new Map(schema.workflows.map((w, i) => [w.id, { w, i }]));
  const clientIds = clientWorkflowIds(schema);
  const reported = new Set<string>();
  schema.entities.forEach((entity, i) => {
    for (const [event, workflowId] of Object.entries(entity.hooks ?? {})) {
      const at = `entities[${i}].hooks.${event}`;
      if (!(ENTITY_HOOKS as readonly string[]).includes(event)) {
        out.error(
          at,
          'INVALID',
          `Sự kiện "${event}" không được hỗ trợ, dùng: ${ENTITY_HOOKS.join(', ')}`,
        );
        continue;
      }
      if (!workflowId) {
        out.error(at, 'REQUIRED', 'Chọn quy trình chạy sau thao tác');
        continue;
      }
      const found = workflows.get(workflowId);
      if (!found) {
        out.error(at, 'UNKNOWN_REF', `Workflow "${workflowId}" không tồn tại`);
        continue;
      }
      if (clientIds.has(workflowId)) {
        out.error(
          at,
          'INVALID',
          `Workflow "${workflowId}" đang gắn vào sự kiện giao diện; hook phía server cần workflow riêng`,
        );
      }
      if (reported.has(workflowId)) continue;
      reported.add(workflowId);
      found.w.nodes.forEach((node, k) => {
        if (!(SERVER_NODE_TYPES as readonly string[]).includes(node.type)) {
          out.error(
            `workflows[${found.i}].nodes[${k}].type`,
            'INVALID',
            `Node ${node.type} chỉ chạy được ở trình duyệt, không dùng được trong workflow hook của ${entity.name}.${event} (cho phép: ${SERVER_NODE_TYPES.join(', ')})`,
          );
        }
      });
    }
  });
}

/** Zod rồi kiểm tra nghiệp vụ; dùng cho `/validate` và bước validate của pipeline. */
export function validateProject(
  input: unknown,
): ValidationReport & { schema?: ProjectSchema } {
  const parsed = parseProject(input);
  if ('errors' in parsed)
    return { valid: false, errors: parsed.errors, warnings: [] };
  return { ...checkParsedProject(parsed.schema), schema: parsed.schema };
}

function checkMiddleware(schema: ProjectSchema, out: Collector) {
  const { session } = resolveMiddleware(schema.middleware);
  const access = sessionSeconds(session.accessTtl);
  const refresh = sessionSeconds(session.refreshTtl);
  if (access !== undefined && refresh !== undefined && refresh <= access)
    out.error(
      'middleware.session.refreshTtl',
      'INVALID',
      'Thời hạn làm mới phải dài hơn thời hạn đăng nhập',
    );
  const cors = schema.middleware?.cors;
  if (!cors?.enabled) return;
  const origins = cors.origins ?? [];
  if (origins.length === 0) {
    out.error(
      'middleware.cors.origins',
      'REQUIRED',
      'Bật CORS cần ít nhất một origin được phép',
    );
  }
  const seen = new Set<string>();
  origins.forEach((origin, i) => {
    if (seen.has(origin)) {
      out.error(
        `middleware.cors.origins[${i}]`,
        'DUPLICATE',
        `Origin "${origin}" bị trùng`,
      );
    }
    seen.add(origin);
  });
}
