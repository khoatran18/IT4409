import type { Workflow, WorkflowNode } from '@codeflow/schema';

const MAX_DEPTH = 100;
const OPS = new Set(['list', 'get', 'create', 'update', 'delete']);
const KINDS = new Set(['success', 'error', 'info']);

const lit = (value: unknown): string => JSON.stringify(value ?? null);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Thân hàm của callApi; `op` lạ bị bỏ qua nên không có chuỗi người dùng nào được nội suy thô vào mã. */
function callApiCode(config: Record<string, unknown>): string {
  const op =
    typeof config.op === 'string' && OPS.has(config.op) ? config.op : 'create';
  const entity = lit(text(config.entity));
  const idSource =
    config.idSource === 'param' ? 'ctx.params?.id' : 'ctx.values.id';
  const target = `entityApi(${entity})`;
  switch (op) {
    case 'list':
      return `result = (await ${target}.list()).data;`;
    case 'get':
      return `result = await ${target}.get(requireId(${idSource}));`;
    case 'update':
      return `result = await ${target}.update(requireId(${idSource}), ctx.values);`;
    case 'delete':
      return `await ${target}.remove(requireId(${idSource}));\nresult = undefined;`;
    default:
      return `result = await ${target}.create(ctx.values);`;
  }
}

function nodeCode(
  workflow: Workflow,
  node: WorkflowNode,
  depth: number,
  seen: Set<string>,
): string {
  if (depth > MAX_DEPTH || seen.has(node.id)) return '';
  const path = new Set(seen).add(node.id);
  const next = (branch?: 'true' | 'false') => {
    const edge = workflow.edges.find(
      (e) =>
        e.from === node.id && (branch === undefined || e.branch === branch),
    );
    const target = edge && workflow.nodes.find((n) => n.id === edge.to);
    return target ? nodeCode(workflow, target, depth + 1, path) : '';
  };
  const config = node.config ?? {};
  const label = `// ${node.type} ${JSON.stringify(node.id).replace(/\*\//g, '')}`;

  switch (node.type) {
    case 'callApi':
      return `${label}\n${callApiCode(config)}\n${next()}`;
    case 'condition': {
      const test = `matches(${lit({ source: config.source, field: config.field, operator: config.operator, value: config.value })}, ctx.values, result)`;
      return `${label}\nif (${test}) {\n${next('true')}\n} else {\n${next('false')}\n}`;
    }
    case 'navigate':
      return `${label}\nctx.navigate(${lit(text(config.to))});\n${next()}`;
    case 'showMessage': {
      const kind =
        typeof config.kind === 'string' && KINDS.has(config.kind)
          ? config.kind
          : 'success';
      return `${label}\nctx.message(${lit(kind)}, ${lit(text(config.text))});\n${next()}`;
    }
    default:
      return next();
  }
}

/** Node bắt đầu: node không có cạnh vào (khớp renderer ở Studio). */
function startOf(workflow: Workflow): WorkflowNode | undefined {
  const targets = new Set(workflow.edges.map((e) => e.to));
  return workflow.nodes.find((n) => !targets.has(n.id));
}

/**
 * Biên dịch đồ thị workflow (cây, condition có hai nhánh) thành các hàm async tuần tự và bảng `workflows`.
 * Lỗi giữa chừng dừng workflow và hiện thông báo lỗi, giống preview.
 */
export function workflowCode(workflows: Workflow[]): string {
  const functions = workflows.map((workflow, index) => {
    const start = startOf(workflow);
    const body = start ? nodeCode(workflow, start, 0, new Set()) : '';
    return `async function workflow${index}(ctx: WorkflowContext): Promise<void> {
  let result: unknown
  void result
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
