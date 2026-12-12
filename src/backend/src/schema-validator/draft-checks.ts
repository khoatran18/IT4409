// [CodeFlow · backend Studio · bộ sinh code (tạo ra UserApp)]
// Kiểm tra mức bản nháp (lúc lưu): sai kiểu, sai định dạng, tên hợp lệ, trùng lặp. Bản nháp thiếu
// thông tin vẫn lưu được.

import {
  COMPONENT_PROP_RULES,
  parseMapping,
  placeholders,
  ENTITY_HOOKS,
  IDENTIFIER_PATTERN,
  PAGE_EVENTS,
  validateComponentProps,
  type ComponentNode,
  type ProjectSchema,
} from '@codeflow/schema';
import {
  acceptsFieldText,
  checkDbLimits,
  isSafeKey,
  isValidIsoDate,
  LIMITS,
  normalizeRoute,
  SCHEMA_BUDGET as budget,
} from './db-limits';
import { RESERVED_FIELD_NAMES } from './component-registry';
import type { SchemaIssue } from './index';
import { workflowCycle } from './workflow-graph';
import { checkWorkflowConfigFormat, NODE_BRANCHES } from './workflow-checks';

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const ROLE_PATTERN = /^[A-Za-z][A-Za-z0-9_-]*$/;
const EVENTS: Readonly<Record<string, readonly string[]>> = {
  Button: ['onClick'],
  Input: ['onChange'],
  Select: ['onChange'],
  Checkbox: ['onChange'],
  Form: ['onSubmit'],
  Table: ['onRowClick'],
};
const CONTAINERS = new Set(['Container', 'Grid', 'Card']);

export function checkDraft(schema: ProjectSchema): SchemaIssue[] {
  const issues = checkDbLimits(schema);
  const add = (
    path: string,
    message: string,
    code: SchemaIssue['code'] = 'INVALID',
  ) => issues.push({ path, message, code });
  const out = {
    error: (path: string, code: SchemaIssue['code'], message: string) =>
      add(path, message, code),
  };
  const count = (path: string, values: readonly unknown[], max: number) => {
    if (values.length > max) add(path, `Tối đa ${max} mục`);
  };
  const unique = (seen: Set<string>, value: string, path: string) => {
    if (seen.has(value)) add(path, 'Giá trị này bị trùng', 'DUPLICATE');
    seen.add(value);
  };
  const id = (value: string, path: string) => {
    if (
      value.length > budget.id ||
      !ID_PATTERN.test(value) ||
      !isSafeKey(value)
    )
      add(
        path,
        `Mã chỉ dùng chữ không dấu, số, _ hoặc -, tối đa ${budget.id} ký tự`,
      );
  };
  const role = (value: string, path: string) => {
    if (
      !ROLE_PATTERN.test(value) ||
      value.length > LIMITS.identifier ||
      !isSafeKey(value)
    )
      add(
        path,
        `Tên vai trò chỉ dùng chữ không dấu, số, _ hoặc -, tối đa ${LIMITS.identifier} ký tự`,
      );
  };
  const identifier = (value: string, path: string) => {
    if (
      value.length > LIMITS.identifier ||
      !IDENTIFIER_PATTERN.test(value) ||
      !isSafeKey(value)
    )
      add(
        path,
        `Tên chỉ dùng chữ không dấu, số hoặc _, tối đa ${LIMITS.identifier} ký tự`,
      );
  };
  const events = (
    events: Record<string, string> | undefined,
    allowed: readonly string[],
    path: string,
  ) => {
    for (const [event, workflow] of Object.entries(events ?? {})) {
      const at = `${path}.${event}`;
      if (!allowed.includes(event)) add(at, 'Sự kiện này không được hỗ trợ');
      if (workflow !== '') id(workflow, at);
    }
  };

  if (!schema.meta.name.trim()) add('meta.name', 'Nhập tên dự án', 'REQUIRED');
  if (schema.meta.version < 1)
    add('meta.version', 'Phiên bản phải từ 1 trở lên');

  count('entities', schema.entities, budget.entities);
  count('roles', schema.roles, budget.roles);
  count('pages', schema.pages, budget.pages);
  count('workflows', schema.workflows, budget.workflows);
  const seenRoles = new Set<string>();
  schema.roles.forEach((value, i) => {
    role(value, `roles[${i}]`);
    unique(seenRoles, value, `roles[${i}]`);
  });

  const seenEntities = new Set<string>();
  schema.entities.forEach((entity, i) => {
    const base = `entities[${i}]`;
    unique(seenEntities, entity.name.toLowerCase(), `${base}.name`);
    count(`${base}.fields`, entity.fields, budget.fields);
    if (entity.displayField)
      identifier(entity.displayField, `${base}.displayField`);
    events(entity.hooks, ENTITY_HOOKS, `${base}.hooks`);
    const seenFields = new Set<string>();
    entity.fields.forEach((field, j) => {
      const path = `${base}.fields[${j}]`;
      unique(seenFields, field.name.toLowerCase(), `${path}.name`);
      if (
        RESERVED_FIELD_NAMES.some(
          (name) => name.toLowerCase() === field.name.toLowerCase(),
        )
      )
        add(`${path}.name`, 'Tên trường này dành riêng cho hệ thống');
      if (field.type === 'ref' && field.unique)
        add(`${path}.unique`, 'Trường liên kết không hỗ trợ duy nhất');
      // Văn bản dài vượt giới hạn chỉ mục của cả MySQL lẫn PostgreSQL (B-tree)
      if (field.type === 'text' && field.unique)
        add(`${path}.unique`, 'Văn bản dài không hỗ trợ duy nhất, hãy dùng kiểu chữ ngắn');
      if (field.entity) identifier(field.entity, `${path}.entity`);
      const seenOptions = new Set<string>();
      field.options?.forEach((option, k) => {
        const at = `${path}.options[${k}]`;
        if (!option.trim()) add(at, 'Lựa chọn không được để trống');
        else unique(seenOptions, option, at);
      });
      if (field.default === undefined) return;
      const expected =
        field.type === 'number' || field.type === 'boolean'
          ? field.type
          : 'string';
      if (field.type === 'ref' || typeof field.default !== expected)
        add(
          `${path}.default`,
          field.type === 'ref'
            ? 'Trường liên kết không có giá trị mặc định'
            : 'Giá trị mặc định sai kiểu',
        );
      else if (
        field.type === 'date' &&
        typeof field.default === 'string' &&
        !isValidIsoDate(field.default)
      )
        add(`${path}.default`, 'Nhập ngày có thật theo dạng YYYY-MM-DD');
      else if (
        field.type === 'enum' &&
        field.options?.length &&
        !field.options.includes(String(field.default))
      )
        add(`${path}.default`, 'Chọn một giá trị mặc định có trong danh sách');
    });
  });

  const entities = new Map(
    schema.entities.map((entity) => [entity.name, entity]),
  );
  for (const [entity, entries] of Object.entries(schema.permissions)) {
    identifier(entity, `permissions.${entity}`);
    for (const name of Object.keys(entries))
      role(name, `permissions.${entity}.${name}`);
    if (
      entities.has(entity) &&
      entries.admin !== undefined &&
      entries.admin !== 'CRUD'
    )
      add(`permissions.${entity}.admin`, 'Quản trị viên luôn có đủ quyền');
  }

  const pageIds = new Set<string>();
  const routes = new Set<string>();
  const componentIds = new Set<string>();
  let componentCount = 0;
  function component(node: ComponentNode, path: string, depth: number) {
    if (++componentCount > budget.components) {
      if (componentCount === budget.components + 1)
        add(path, `Tối đa ${budget.components} thành phần trong dự án`);
      return;
    }
    if (depth > budget.componentDepth) {
      add(path, `Tối đa ${budget.componentDepth} cấp thành phần`);
      return;
    }
    id(node.id, `${path}.id`);
    unique(componentIds, node.id, `${path}.id`);
    if (!Object.hasOwn(COMPONENT_PROP_RULES, node.type)) {
      add(`${path}.type`, 'Thành phần này không được hỗ trợ', 'UNKNOWN_REF');
    } else {
      for (const issue of validateComponentProps(
        node.type,
        node.props,
        LIMITS,
      )) {
        const duplicate = issue.message === 'Mục này bị trùng';
        add(
          `${path}.props.${issue.path}`,
          issue.message,
          duplicate ? 'DUPLICATE' : 'INVALID',
        );
      }
    }
    const { entity, filterField, filterValue } = node.props;
    if (
      (node.type === 'Stat' || node.type === 'Chart') &&
      typeof entity === 'string' &&
      typeof filterField === 'string' &&
      typeof filterValue === 'string' &&
      filterValue.trim()
    ) {
      const field = entities
        .get(entity)
        ?.fields.find(({ name }) => name === filterField);
      const type =
        field?.type ??
        (filterField === 'createdAt' || filterField === 'updatedAt'
          ? 'date'
          : undefined);
      if (type && !acceptsFieldText(type, filterValue, field?.options))
        add(
          `${path}.props.filterValue`,
          'Nhập giá trị lọc phù hợp với trường đã chọn',
        );
    }
    const supportedEvents = Object.hasOwn(EVENTS, node.type)
      ? EVENTS[node.type]
      : [];
    events(node.events, supportedEvents, `${path}.events`);
    if (node.children?.length && !CONTAINERS.has(node.type))
      add(`${path}.children`, 'Thành phần này không chứa được thành phần khác');
    node.children?.forEach((child, i) =>
      component(child, `${path}.children[${i}]`, depth + 1),
    );
  }

  schema.pages.forEach((page, i) => {
    const path = `pages[${i}]`;
    id(page.id, `${path}.id`);
    unique(pageIds, page.id, `${path}.id`);
    unique(routes, normalizeRoute(page.route), `${path}.route`);
    if (!page.title.trim())
      add(`${path}.title`, 'Nhập tiêu đề trang', 'REQUIRED');
    count(`${path}.requireRole`, page.requireRole, budget.roles);
    const requiredRoles = new Set<string>();
    page.requireRole.forEach((value, j) => {
      const at = `${path}.requireRole[${j}]`;
      role(value, at);
      unique(requiredRoles, value, at);
    });
    events(page.events, PAGE_EVENTS, `${path}.events`);
    page.components.forEach((node, j) =>
      component(node, `${path}.components[${j}]`, 1),
    );
  });

  const workflowIds = new Set<string>();
  schema.workflows.forEach((workflow, i) => {
    const path = `workflows[${i}]`;
    id(workflow.id, `${path}.id`);
    unique(workflowIds, workflow.id, `${path}.id`);
    count(`${path}.nodes`, workflow.nodes, budget.nodes);
    count(`${path}.edges`, workflow.edges, budget.edges);
    const nodeIds = new Set<string>();
    const nodeTypes = new Map(
      workflow.nodes.map((node) => [node.id, node.type]),
    );
    workflow.nodes.forEach((node, j) => {
      const at = `${path}.nodes[${j}]`;
      id(node.id, `${at}.id`);
      unique(nodeIds, node.id, `${at}.id`);
      checkWorkflowConfigFormat(node, at, out);
      const { entity, op, payload } = node.config;
      if (
        node.type !== 'callApi' ||
        typeof entity !== 'string' ||
        !Array.isArray(payload) ||
        (op !== 'create' && op !== 'update')
      )
        return;
      const fields = new Map(
        entities
          .get(entity)
          ?.fields.map((field) => [
            field.type === 'ref' ? `${field.name}Id` : field.name,
            field,
          ]),
      );
      payload.forEach((line: unknown, k) => {
        const pair = parseMapping([line])[0];
        if (!pair) return;
        const [name, value] = pair;
        const field = fields.get(name);
        if (
          field &&
          !placeholders(value).length &&
          !acceptsFieldText(field.type, value, field.options)
        )
          add(
            `${at}.config.payload[${k}]`,
            'Nhập giá trị phù hợp với trường đã chọn',
          );
      });
    });
    const outputs = new Set<string>();
    const inputs = new Set<string>();
    workflow.edges.forEach((edge, j) => {
      const at = `${path}.edges[${j}]`;
      id(edge.from, `${at}.from`);
      id(edge.to, `${at}.to`);
      unique(outputs, `${edge.from}:${edge.branch ?? ''}`, `${at}.branch`);
      const type = nodeTypes.get(edge.from);
      if (type) {
        const branches = NODE_BRANCHES[type] ?? [];
        if (
          branches.length
            ? !edge.branch || !branches.includes(edge.branch)
            : edge.branch !== undefined
        ) {
          add(`${at}.branch`, 'Chọn nhánh phù hợp với bước này');
          return;
        }
      }
      unique(inputs, edge.to, `${at}.to`);
    });
    if (
      workflow.nodes.length <= budget.nodes &&
      workflow.edges.length <= budget.edges &&
      workflowCycle(workflow)
    )
      add(`${path}.edges`, 'Bỏ vòng nối trong quy trình');
  });

  const origins = schema.middleware?.cors?.origins ?? [];
  const seenOrigins = new Set<string>();
  for (const [i, origin] of origins.entries()) {
    const path = `middleware.cors.origins[${i}]`;
    const url = URL.parse(origin);
    if (
      !url ||
      url.origin === 'null' ||
      !url.hostname
        .split('.')
        .every((part) =>
          /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part),
        ) ||
      url.origin !== origin
    )
      add(path, 'Nhập địa chỉ web đầy đủ, không có dấu / cuối');
    else unique(seenOrigins, url.origin, path);
  }
  for (const key of ['accessTtl', 'refreshTtl'] as const) {
    const ttl = schema.middleware?.session?.[key];
    if (ttl !== undefined && sessionSeconds(ttl) === undefined)
      add(`middleware.session.${key}`, 'Nhập thời hạn từ 1 giây đến 365 ngày');
  }
  return issues;
}

export function sessionSeconds(ttl: string): number | undefined {
  if (!/^[1-9][0-9]{0,5}[smhd]$/.test(ttl)) return;
  const units: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
  const seconds = Number(ttl.slice(0, -1)) * units[ttl.slice(-1)];
  return seconds >= 1 && seconds <= 365 * units.d ? seconds : undefined;
}
