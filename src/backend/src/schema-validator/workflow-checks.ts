// [CodeFlow · backend Studio · bộ sinh code (tạo ra UserApp)]
// Kiểm tra từng node workflow: cấu hình đúng định dạng, entity và field tồn tại, nhánh đúng, biến
// chưa gán, hook server chỉ dùng node hợp lệ.

import {
  IDENTIFIER_PATTERN,
  MAX_DELAY_MS,
  parseMapping,
  placeholders,
  SCOPE_ROOTS,
  type ProjectSchema,
  type Workflow,
  type WorkflowNode,
} from '@codeflow/schema';
import { isPageRoute, isSafeKey, LIMITS } from './db-limits';
import type { IssueCode } from './index';

/** Nơi nhận lỗi/cảnh báo; khớp với `Collector` của validator. */
export interface IssueSink {
  error(path: string, code: IssueCode, message: string): void;
}

const IDENTIFIER = IDENTIFIER_PATTERN;
const OPS = ['list', 'get', 'create', 'update', 'delete'];
const ID_SOURCES = ['values', 'param', 'item', 'result'];
const OPERATORS = ['eq', 'neq', 'gt', 'lt', 'contains', 'empty'];
const MESSAGE_KINDS = ['success', 'error', 'info'];
const VARIABLE_MODES = ['set', 'add', 'append'];
const PROPERTY_PATH = /^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*$/;
const SOURCE_PATH = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)*$/;

type ConfigRule =
  | 'text'
  | 'identifier'
  | 'path'
  | 'scope'
  | 'route'
  | 'delay'
  | 'payload'
  | readonly string[];

const CONFIG_RULES: Record<WorkflowNode['type'], Record<string, ConfigRule>> = {
  callApi: {
    entity: 'identifier',
    op: OPS,
    idSource: ID_SOURCES,
    payload: 'payload',
    saveAs: 'identifier',
  },
  condition: {
    source: SCOPE_ROOTS.filter((root) => root !== 'index'),
    field: 'path',
    operator: OPERATORS,
    value: 'text',
  },
  navigate: { to: 'route' },
  showMessage: { text: 'text', kind: MESSAGE_KINDS },
  confirm: { text: 'text' },
  setVariable: { name: 'identifier', mode: VARIABLE_MODES, value: 'text' },
  delay: { ms: 'delay' },
  forEach: { list: 'scope' },
};

export function checkWorkflowConfigFormat(
  node: WorkflowNode,
  base: string,
  out: IssueSink,
) {
  const rules = CONFIG_RULES[node.type];
  for (const [key, value] of Object.entries(node.config)) {
    const at = `${base}.config.${key}`;
    const invalid = (message: string) => out.error(at, 'INVALID', message);
    if (!Object.hasOwn(rules, key)) {
      invalid('Thiết lập này không được hỗ trợ');
      continue;
    }
    const rule = rules[key];
    if (rule === 'delay') {
      if (
        typeof value !== 'number' ||
        !Number.isInteger(value) ||
        value < 0 ||
        value > MAX_DELAY_MS
      )
        invalid(`Nhập số nguyên từ 0 đến ${MAX_DELAY_MS}`);
    } else if (rule === 'payload') {
      if (
        !Array.isArray(value) ||
        value.length > LIMITS.enumOptions ||
        value.some(
          (line: unknown) =>
            typeof line !== 'string' ||
            line.length > LIMITS.string ||
            parseMapping([line]).length !== 1,
        )
      )
        invalid('Mỗi dòng dữ liệu phải có dạng tên=giá trị');
    } else if (typeof value !== 'string') {
      invalid('Hãy nhập chữ');
    } else if (typeof rule !== 'string') {
      if (!rule.includes(value))
        invalid(`Chọn một giá trị: ${rule.join(', ')}`);
    } else if (rule === 'route') {
      if (value !== '' && !isPageRoute(value))
        invalid('Nhập đường dẫn trang hợp lệ');
    } else if (rule === 'identifier') {
      if (
        value !== '' &&
        (value.length > LIMITS.identifier ||
          !IDENTIFIER.test(value) ||
          !isSafeKey(value))
      )
        invalid('Tên chỉ dùng chữ không dấu, số hoặc _, bắt đầu bằng chữ');
    } else if (rule === 'text' && value.length > LIMITS.string) {
      invalid(`Tối đa ${LIMITS.string} ký tự`);
    } else if (rule === 'path' || rule === 'scope') {
      const pathPattern = rule === 'scope' ? SOURCE_PATH : PROPERTY_PATH;
      const parts = value.split('.');
      const scopeInvalid =
        rule === 'scope' &&
        !(SCOPE_ROOTS as readonly string[]).includes(parts[0]);
      if (
        value !== '' &&
        (value.length > LIMITS.string ||
          !pathPattern.test(value) ||
          !parts.every(isSafeKey) ||
          scopeInvalid)
      )
        invalid('Nhập đường dẫn dữ liệu hợp lệ');
    }
  }
}

/** Nhánh ra hợp lệ của từng loại node; node không có trong bảng chỉ có một đầu ra không nhánh. */
export const NODE_BRANCHES: Record<string, readonly string[]> = {
  condition: ['true', 'false'],
  confirm: ['true', 'false'],
  forEach: ['body', 'done'],
};

/** Giá trị cấu hình ở dạng chuỗi; giá trị không phải chuỗi/số coi như rỗng để các phép so sánh danh sách cho phép đều sai. */
const asText = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

const isBlank = (value: unknown) =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.trim() === '');

/** Id các node nằm trong nhánh "body" của một For each (kể cả lồng nhau). */
function loopBodyNodes(workflow: Workflow): Set<string> {
  const inside = new Set<string>();
  const visit = (id: string) => {
    if (inside.has(id)) return;
    inside.add(id);
    for (const edge of workflow.edges) if (edge.from === id) visit(edge.to);
  };
  for (const edge of workflow.edges) if (edge.branch === 'body') visit(edge.to);
  return inside;
}

/** Các chuỗi cấu hình của node (kể cả từng dòng của danh sách) cùng tên prop. */
function templateStrings(node: WorkflowNode) {
  const found: { prop: string; text: string }[] = [];
  for (const [prop, value] of Object.entries(node.config)) {
    if (typeof value === 'string') found.push({ prop, text: value });
    else if (Array.isArray(value))
      for (const line of value)
        if (typeof line === 'string') found.push({ prop, text: line });
  }
  return found;
}

function checkNodeConfig(
  node: WorkflowNode,
  base: string,
  entities: ReadonlyMap<string, ProjectSchema['entities'][number]>,
  out: IssueSink,
) {
  const c = node.config;
  const at = (prop: string) => `${base}.config.${prop}`;

  switch (node.type) {
    case 'callApi': {
      const entity =
        typeof c.entity === 'string' ? entities.get(c.entity) : undefined;
      if (isBlank(c.entity))
        out.error(at('entity'), 'REQUIRED', 'Call API chưa chọn entity');
      else if (!entity)
        out.error(
          at('entity'),
          'UNKNOWN_REF',
          `Entity "${asText(c.entity)}" không tồn tại`,
        );
      if (c.op === undefined)
        out.error(at('op'), 'REQUIRED', 'Chọn thao tác dữ liệu');
      else if (!OPS.includes(asText(c.op)))
        out.error(
          at('op'),
          'INVALID',
          `op phải là một trong: ${OPS.join(', ')}`,
        );
      if (c.idSource !== undefined && !ID_SOURCES.includes(asText(c.idSource)))
        out.error(
          at('idSource'),
          'INVALID',
          `idSource phải là một trong: ${ID_SOURCES.join(', ')}`,
        );
      if (!isBlank(c.saveAs) && !IDENTIFIER.test(asText(c.saveAs)))
        out.error(at('saveAs'), 'INVALID', 'saveAs phải là tên biến hợp lệ');
      if (c.payload !== undefined) {
        const lines: unknown[] = Array.isArray(c.payload) ? c.payload : [];
        const pairs = parseMapping(c.payload);
        if (pairs.length !== lines.length)
          out.error(
            at('payload'),
            'INVALID',
            'Mỗi dòng payload phải có dạng tên=giá trị',
          );
        if (entity) {
          const writable = new Set(entity.fields.map((f) => payloadName(f)));
          const seen = new Set<string>();
          for (const [field] of pairs) {
            if (!writable.has(field))
              out.error(
                at('payload'),
                'UNKNOWN_REF',
                `Field "${field}" không có trong ${entity.name}`,
              );
            else if (seen.has(field))
              out.error(
                at('payload'),
                'DUPLICATE',
                `Field "${field}" bị lặp trong payload`,
              );
            seen.add(field);
          }
        }
      }
      return;
    }
    case 'condition': {
      if (
        c.source !== undefined &&
        !(SCOPE_ROOTS as readonly string[]).includes(asText(c.source))
      )
        out.error(
          at('source'),
          'INVALID',
          `source phải là một trong: ${SCOPE_ROOTS.join(', ')}`,
        );
      if (c.operator !== undefined && !OPERATORS.includes(asText(c.operator)))
        out.error(
          at('operator'),
          'INVALID',
          `operator phải là một trong: ${OPERATORS.join(', ')}`,
        );
      if (
        (c.source === undefined ||
          c.source === 'values' ||
          c.source === 'params') &&
        isBlank(c.field)
      )
        out.error(at('field'), 'REQUIRED', 'Chọn trường cần so sánh');
      if (c.operator !== 'empty' && isBlank(c.value))
        out.error(
          at('value'),
          'REQUIRED',
          'Condition chưa nhập giá trị so sánh',
        );
      return;
    }
    case 'showMessage': {
      if (isBlank(c.text))
        out.error(at('text'), 'REQUIRED', 'Show message chưa nhập nội dung');
      if (c.kind !== undefined && !MESSAGE_KINDS.includes(asText(c.kind)))
        out.error(
          at('kind'),
          'INVALID',
          `kind phải là một trong: ${MESSAGE_KINDS.join(', ')}`,
        );
      return;
    }
    case 'confirm': {
      if (isBlank(c.text))
        out.error(at('text'), 'REQUIRED', 'Confirm chưa nhập câu hỏi');
      return;
    }
    case 'setVariable': {
      if (isBlank(c.name))
        out.error(at('name'), 'REQUIRED', 'Set variable chưa đặt tên biến');
      else if (!IDENTIFIER.test(asText(c.name)))
        out.error(at('name'), 'INVALID', 'Tên biến chỉ gồm chữ, số, "_"');
      if (c.mode !== undefined && !VARIABLE_MODES.includes(asText(c.mode)))
        out.error(
          at('mode'),
          'INVALID',
          `mode phải là một trong: ${VARIABLE_MODES.join(', ')}`,
        );
      return;
    }
    case 'delay': {
      const ms = typeof c.ms === 'number' ? c.ms : NaN;
      if (
        c.ms === undefined ||
        !Number.isFinite(ms) ||
        ms < 0 ||
        ms > MAX_DELAY_MS
      )
        out.error(at('ms'), 'INVALID', 'ms phải là số từ 0 đến 10000');
      return;
    }
    case 'forEach': {
      if (c.list !== undefined && isBlank(c.list)) {
        out.error(at('list'), 'REQUIRED', 'Chọn danh sách cần lặp');
        return;
      }
      const list = c.list === undefined ? 'result' : asText(c.list);
      const root = list.split('.')[0];
      if (
        !(SCOPE_ROOTS as readonly string[]).includes(root) ||
        !/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)*$/.test(list)
      )
        out.error(
          at('list'),
          'INVALID',
          `list phải là đường dẫn bắt đầu bằng ${SCOPE_ROOTS.join(', ')}`,
        );
      return;
    }
    default:
      return;
  }
}

/** Tên field khi gửi lên API: field ref được gửi dưới tên cột khóa ngoại `<tên>Id`. */
function payloadName(field: { name: string; type: string }): string {
  return field.type === 'ref' ? `${field.name}Id` : field.name;
}

/**
 * Kiểm tra từng node của workflow: cấu hình theo loại node, nhánh ra hợp lệ và các placeholder `{{...}}`
 * (gốc hợp lệ, `item`/`index` chỉ trong nhánh body, `vars.x` phải có node gán x).
 */
export function checkWorkflowNodes(
  workflow: Workflow,
  base: string,
  schema: ProjectSchema,
  out: IssueSink,
) {
  const types = new Map(workflow.nodes.map((n) => [n.id, n.type]));
  const entities = new Map(schema.entities.map((e) => [e.name, e]));
  workflow.nodes.forEach((node, k) =>
    checkNodeConfig(node, `${base}.nodes[${k}]`, entities, out),
  );

  workflow.edges.forEach((edge, k) => {
    const type = types.get(edge.from);
    if (!type) return;
    const branches = NODE_BRANCHES[type];
    const path = `${base}.edges[${k}].branch`;
    if (branches && (!edge.branch || !branches.includes(edge.branch)))
      out.error(
        path,
        'INVALID',
        `Cạnh ra của ${type} phải có nhánh: ${branches.join(' hoặc ')}`,
      );
    else if (!branches && edge.branch)
      out.error(path, 'INVALID', `Node ${type} không có nhánh`);
  });

  const inLoop = loopBodyNodes(workflow);
  const assigned = new Set<string>();
  for (const node of workflow.nodes) {
    if (node.type === 'setVariable' && typeof node.config.name === 'string')
      assigned.add(node.config.name);
    if (node.type === 'callApi' && typeof node.config.saveAs === 'string')
      assigned.add(node.config.saveAs);
  }
  workflow.nodes.forEach((node, k) => {
    const paths = templateStrings(node).flatMap(({ prop, text }) =>
      placeholders(text).map((path) => ({ prop, path })),
    );
    // gốc sai của `list` đã được báo ở checkNodeConfig; ở đây chỉ kiểm item/vars của gốc hợp lệ
    if (
      node.type === 'forEach' &&
      typeof node.config.list === 'string' &&
      (SCOPE_ROOTS as readonly string[]).includes(
        node.config.list.split('.')[0],
      )
    )
      paths.push({ prop: 'list', path: node.config.list });
    if (node.type === 'condition' && node.config.source === 'item')
      paths.push({ prop: 'source', path: 'item' });
    for (const { prop, path } of paths) {
      const parts = path.split('.');
      const [root, name] = parts;
      const at = `${base}.nodes[${k}].config.${prop}`;
      if (!parts.every(isSafeKey)) {
        out.error(at, 'INVALID', 'Đường dẫn dữ liệu không hợp lệ');
      } else if (!(SCOPE_ROOTS as readonly string[]).includes(root)) {
        out.error(
          at,
          'INVALID',
          `{{${path}}} không hợp lệ, gốc phải là ${SCOPE_ROOTS.join(', ')}`,
        );
      } else if (
        (root === 'item' || root === 'index') &&
        !inLoop.has(node.id)
      ) {
        out.error(
          at,
          'INVALID',
          `{{${path}}} chỉ dùng được trong nhánh body của For each`,
        );
      } else if (root === 'vars' && name && !assigned.has(name)) {
        out.error(
          at,
          'UNKNOWN_REF',
          `Biến "${name}" chưa được gán bởi Set variable hoặc saveAs`,
        );
      }
    }
  });
}
