// [CodeFlow · backend Studio · bộ sinh code (tạo ra UserApp)]
// Biên dịch đồ thị workflow thành hàm TypeScript tuần tự: workflowCode cho trình duyệt,
// serverWorkflowCode cho hook phía server.

import {
  ENTITY_HOOKS,
  SERVER_NODE_TYPES,
  type Entity,
  type ProjectSchema,
  type Workflow,
  type WorkflowNode,
} from '@codeflow/schema';
import type { HelperOptions } from 'handlebars';
import { camelCase } from './case';

const MAX_DEPTH = 100;
const OPS = new Set(['list', 'get', 'create', 'update', 'delete']);
const KINDS = new Set(['success', 'error', 'info']);
const ID_SOURCES = new Set(['values', 'param', 'item', 'result']);
const MODES = new Set(['set', 'add', 'append']);
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

const lit = (value: unknown): string => JSON.stringify(value ?? null);
const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/**
 * Thân hàm của callApi. Mọi chuỗi người dùng nhập đều đi qua `lit` (JSON) hoặc bị lọc theo danh sách cho phép
 * nên không có chuỗi nào được nội suy thô vào mã.
 */
function callApiCode(
  config: Record<string, unknown>,
  entities: readonly Entity[],
): string {
  const op =
    typeof config.op === 'string' && OPS.has(config.op) ? config.op : 'create';
  const idSource =
    typeof config.idSource === 'string' && ID_SOURCES.has(config.idSource)
      ? config.idSource
      : 'values';
  const payload = Array.isArray(config.payload)
    ? config.payload.filter((line) => typeof line === 'string')
    : [];
  const target = `entityApi(${lit(text(config.entity))})`;
  const types = payloadTypes(entities.find((e) => e.name === config.entity));
  const id = `requireId(recordId(${lit(idSource)}, scope))`;
  const body = (() => {
    switch (op) {
      case 'list':
        return `scope.result = (await ${target}.list()).data;`;
      case 'get':
        return `scope.result = await ${target}.get(${id});`;
      case 'update':
        return `scope.result = await ${target}.update(${id}, buildPayload(${lit(payload)}, scope${types}));`;
      case 'delete':
        return `await ${target}.remove(${id});\nscope.result = undefined;`;
      default:
        return `scope.result = await ${target}.create(buildPayload(${lit(payload)}, scope${types}));`;
    }
  })();
  const saveAs =
    typeof config.saveAs === 'string' && IDENTIFIER.test(config.saveAs)
      ? `\nscope.vars[${lit(config.saveAs)}] = scope.result;`
      : '';
  return `${body}${saveAs}`;
}

/**
 * Call API chạy ở server: thao tác trực tiếp trên Prisma (không qua HTTP, không qua phân quyền, không kích hoạt hook khác
 * nên không có vòng lặp hook). Dữ liệu ghi đi qua schema Zod của entity (cùng luật với API).
 */
function serverCallApiCode(
  config: Record<string, unknown>,
  entities: readonly Entity[],
): string {
  const op =
    typeof config.op === 'string' && OPS.has(config.op) ? config.op : 'create';
  const idSource =
    typeof config.idSource === 'string' && ID_SOURCES.has(config.idSource)
      ? config.idSource
      : 'values';
  const payload = Array.isArray(config.payload)
    ? config.payload.filter((line) => typeof line === 'string')
    : [];
  const model = `model(${lit(text(config.entity))})`;
  const types = payloadTypes(entities.find((e) => e.name === config.entity));
  const id = `requireId(recordId(${lit(idSource)}, scope))`;
  const body = (() => {
    switch (op) {
      case 'list':
        return `scope.result = await ${model}.delegate.findMany({ take: MAX_LOOP });`;
      case 'get':
        return `scope.result = found(await ${model}.delegate.findUnique({ where: { id: ${id} } }));`;
      case 'update':
        return `scope.result = await ${model}.delegate.update({ where: { id: ${id} }, data: ${model}.schema.partial().parse(buildPayload(${lit(payload)}, scope${types})) });`;
      case 'delete':
        return `await ${model}.delegate.delete({ where: { id: ${id} } });\nscope.result = undefined;`;
      default:
        return `scope.result = await ${model}.delegate.create({ data: ownedData(${model}, buildPayload(${lit(payload)}, scope${types}), ctx) });`;
    }
  })();
  const saveAs =
    typeof config.saveAs === 'string' && IDENTIFIER.test(config.saveAs)
      ? `\nscope.vars[${lit(config.saveAs)}] = scope.result;`
      : '';
  return `${body}${saveAs}`;
}

/**
 * Kiểu của các field number/boolean để ép kiểu payload (tên field khi gửi lên API, field ref gửi theo `<tên>Id`);
 * rỗng khi entity không có field nào cần ép.
 */
function payloadTypes(entity: Entity | undefined): string {
  const types = Object.fromEntries(
    (entity?.fields ?? [])
      .filter((f) => f.type === 'number' || f.type === 'boolean')
      .map((f) => [f.name, f.type]),
  );
  return Object.keys(types).length > 0 ? `, ${lit(types)}` : '';
}

/** Nhánh ra của node theo tên nhánh (hoặc cạnh duy nhất khi `branch` bỏ trống). */
function edgeTarget(
  workflow: Workflow,
  node: WorkflowNode,
  branch?: string,
): WorkflowNode | undefined {
  const edge = workflow.edges.find(
    (e) => e.from === node.id && (branch === undefined || e.branch === branch),
  );
  return edge && workflow.nodes.find((n) => n.id === edge.to);
}

/** Nơi workflow chạy: trình duyệt (UserApp frontend) hoặc server (hook của entity ở UserApp backend). */
type Target = 'client' | 'server';

function nodeCode(
  workflow: Workflow,
  node: WorkflowNode,
  depth: number,
  seen: Set<string>,
  entities: readonly Entity[],
  target: Target = 'client',
): string {
  if (depth > MAX_DEPTH || seen.has(node.id)) return '';
  // Node chỉ có nghĩa ở trình duyệt (Navigate, Show message, Confirm, Delay) bị bỏ qua khi chạy ở server;
  // validator đã chặn trường hợp này nên đây chỉ là lớp bảo vệ.
  if (
    target === 'server' &&
    !(SERVER_NODE_TYPES as readonly string[]).includes(node.type)
  ) {
    const only = edgeTarget(workflow, node);
    return only
      ? nodeCode(
          workflow,
          only,
          depth + 1,
          new Set(seen).add(node.id),
          entities,
          target,
        )
      : '';
  }
  const path = new Set(seen).add(node.id);
  const run = (to: WorkflowNode | undefined) =>
    to ? nodeCode(workflow, to, depth + 1, path, entities, target) : '';
  const next = (branch?: string) => run(edgeTarget(workflow, node, branch));
  const config = node.config ?? {};
  const comment = `// ${node.type} ${JSON.stringify(node.id).replace(/\*\//g, '')}`;
  // Ở server mỗi node tiêu một "bước" của bộ chặn vòng lặp vô hạn
  const label = target === 'server' ? `${comment}\nstep();` : comment;

  switch (node.type) {
    case 'callApi':
      return `${label}\n${target === 'server' ? serverCallApiCode(config, entities) : callApiCode(config, entities)}\n${next()}`;
    case 'condition': {
      const test = `matches(${lit({ source: config.source, field: config.field, operator: config.operator, value: config.value })}, scope)`;
      return `${label}\nif (${test}) {\n${next('true')}\n}${otherwise(next('false'))}`;
    }
    case 'confirm':
      return `${label}\nif (await ctx.confirm(interpolate(${lit(text(config.text))}, scope))) {\n${next('true')}\n}${otherwise(next('false'))}`;
    case 'navigate':
      return `${label}\nctx.navigate(${lit(text(config.to))});\n${next()}`;
    case 'showMessage': {
      const kind =
        typeof config.kind === 'string' && KINDS.has(config.kind)
          ? config.kind
          : 'success';
      return `${label}\nctx.message(${lit(kind)}, interpolate(${lit(text(config.text))}, scope));\n${next()}`;
    }
    case 'setVariable': {
      const mode =
        typeof config.mode === 'string' && MODES.has(config.mode)
          ? config.mode
          : 'set';
      const assignment = lit({
        name: config.name,
        value: config.value,
        mode,
      });
      return `${label}\nassignVariable(scope.vars, ${assignment}, scope);\n${next()}`;
    }
    case 'delay':
      return `${label}\nawait new Promise((resolve) => setTimeout(resolve, delayMs(${lit(config.ms)})));\n${next()}`;
    case 'forEach': {
      const list = typeof config.list === 'string' ? config.list : 'result';
      return `${label}
{
  const items = listOf(${lit(list)}, scope);
  const saved = { item: scope.item, index: scope.index };
  for (let i = 0; i < items.length; i++) {
${target === 'server' ? '    step();\n' : ''}    scope.item = items[i];
    scope.index = i;
${next('body')}
  }
  scope.item = saved.item;
  scope.index = saved.index;
}
${next('done')}`;
    }
    default:
      return next();
  }
}

/** Nhánh `else` chỉ được sinh khi nhánh sai có node để chạy. */
function otherwise(code: string): string {
  return code.trim() === '' ? '' : ` else {\n${code}\n}`;
}

/** Node bắt đầu: node không có cạnh vào (khớp renderer ở Studio). */
function startOf(workflow: Workflow): WorkflowNode | undefined {
  const targets = new Set(workflow.edges.map((e) => e.to));
  return workflow.nodes.find((n) => !targets.has(n.id));
}

/** Id các workflow được dùng làm hook của entity (chạy ở server, không đưa vào bundle trình duyệt). */
function hookWorkflowIds(schema: ProjectSchema | undefined): Set<string> {
  return new Set(
    (schema?.entities ?? []).flatMap((entity) =>
      ENTITY_HOOKS.flatMap((event) => entity.hooks?.[event] ?? []),
    ),
  );
}

/** Lấy schema từ context gốc của Handlebars khi helper được gọi từ template. */
function rootSchema(options: unknown): ProjectSchema | undefined {
  return (options as HelperOptions | undefined)?.data?.root?.schema as
    ProjectSchema | undefined;
}

/**
 * Biên dịch đồ thị workflow thành các hàm async tuần tự và bảng `workflows`. Condition và Confirm thành
 * if/else, For each thành vòng `for`. Mã sinh ra dùng các hàm của `runtime.ts` (cùng nguồn với preview của Studio).
 * Lỗi giữa chừng dừng workflow và hiện thông báo lỗi, giống preview.
 * Workflow dùng làm hook của entity chạy ở server nên không được biên dịch cho trình duyệt.
 */
export function workflowCode(
  allWorkflows: Workflow[],
  entitiesOrOptions: readonly Entity[] | HelperOptions = [],
): string {
  // Template gọi `{{{workflowCode schema.workflows}}}`: lấy entity từ context gốc để ép kiểu payload
  const schema = Array.isArray(entitiesOrOptions)
    ? undefined
    : rootSchema(entitiesOrOptions);
  const entities: readonly Entity[] = Array.isArray(entitiesOrOptions)
    ? entitiesOrOptions
    : (schema?.entities ?? []);
  const hooks = hookWorkflowIds(schema);
  const workflows = allWorkflows.filter((w) => !hooks.has(w.id));
  const functions = workflows.map((workflow, index) => {
    const start = startOf(workflow);
    const body = start ? nodeCode(workflow, start, 0, new Set(), entities) : '';
    return `async function workflow${index}(ctx: WorkflowContext): Promise<void> {
  const scope: WorkflowScope = { values: ctx.values, params: ctx.params, vars: {} }
  void scope
  try {
${body}
  } catch (error) {
    ctx.message('error', errorMessage(error))
  }
}`;
  });
  const table = workflows.map(
    (workflow, index) => `  ${lit(workflow.id)}: workflow${index},`,
  );
  return `${functions.join('\n\n')}\n\nconst workflows: Record<string, (ctx: WorkflowContext) => Promise<void>> = {\n${table.join('\n')}\n}`;
}

/**
 * Phần thân của `backend/src/workflows/index.ts`: bảng model (Prisma delegate + schema Zod), hàm cho từng workflow
 * dùng làm hook, và bảng `hooks` (entity -> sự kiện -> hàm). Gọi từ template với context gốc của Handlebars.
 */
export function serverWorkflowCode(options: HelperOptions): string {
  const schema = rootSchema(options);
  if (!schema) return '';
  const used = hookWorkflowIds(schema);
  const byId = new Map(schema.workflows.map((w) => [w.id, w]));
  const names = [...used].filter((id) => byId.has(id));
  const models = schema.entities.map((entity) => {
    const camel = camelCase(entity.name);
    return `  ${lit(entity.name)}: { delegate: prisma.${camel} as unknown as Delegate, schema: ${camel}InputSchema as unknown as Schema, ownerOnly: ${entity.ownerOnly} },`;
  });
  const functions = names.map((id, index) => {
    const workflow = byId.get(id)!;
    const start = startOf(workflow);
    const body = start
      ? nodeCode(workflow, start, 0, new Set(), schema.entities, 'server')
      : '';
    return `async function hook${index}(ctx: HookContext): Promise<void> {
  const scope: WorkflowScope = { values: ctx.values, params: ctx.params, vars: {} }
  const step = createStepGuard()
  void scope
  void step
${body}
}`;
  });
  const functionOf = new Map(names.map((id, index) => [id, `hook${index}`]));
  const table = schema.entities.flatMap((entity) => {
    const entries = ENTITY_HOOKS.flatMap((event) => {
      const workflow = entity.hooks?.[event];
      const fn = workflow ? functionOf.get(workflow) : undefined;
      return fn ? [`    ${event}: ${fn},`] : [];
    });
    return entries.length > 0
      ? [`  ${lit(entity.name)}: {\n${entries.join('\n')}\n  },`]
      : [];
  });
  return `const models: Record<string, { delegate: Delegate; schema: Schema; ownerOnly: boolean }> = {
${models.join('\n')}
}

function model(name: string) {
  const found = models[name]
  if (!found) throw new Error(\`Entity "\${name}" không tồn tại\`)
  return found
}

/** Dữ liệu tạo mới đã qua schema Zod của entity; entity ownerOnly gán chủ sở hữu là người thao tác. */
function ownedData(m: { schema: Schema; ownerOnly: boolean }, payload: Record<string, unknown>, ctx: HookContext) {
  return { ...m.schema.parse(payload), ...(m.ownerOnly ? { ownerId: ctx.actorId } : {}) }
}

function found<T>(value: T | null): T {
  if (value === null) throw new Error('Không tìm thấy bản ghi')
  return value
}

function requireId(value: unknown): string {
  if (value === undefined || value === null || value === '') throw new Error('Thiếu id bản ghi cho workflow')
  return String(value)
}

${functions.join('\n\n')}

const hooks: Record<string, Partial<Record<HookEvent, (ctx: HookContext) => Promise<void>>>> = {
${table.join('\n')}
}`;
}
