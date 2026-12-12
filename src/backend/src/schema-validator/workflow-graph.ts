// [CodeFlow · backend Studio · bộ sinh code (tạo ra UserApp)]
// Phân tích đồ thị workflow: phát hiện vòng lặp và node không với tới được.

import type { Workflow } from '@codeflow/schema';

function graph(workflow: Workflow) {
  const adjacent = new Map(
    workflow.nodes.map(({ id }) => [id, [] as string[]]),
  );
  const targets = new Set<string>();
  for (const { from, to } of workflow.edges) {
    const links = adjacent.get(from);
    if (links && adjacent.has(to)) {
      links.push(to);
      targets.add(to);
    }
  }
  return { adjacent, targets };
}

/** Một vòng bị generator cắt mất và khiến luồng thiết kế khác luồng thực thi. */
export function workflowCycle(workflow: Workflow): boolean {
  const { adjacent } = graph(workflow);
  const visiting = new Set<string>();
  const visited = new Set<string>();
  function visit(id: string): boolean {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    if (adjacent.get(id)?.some(visit)) return true;
    visiting.delete(id);
    visited.add(id);
    return false;
  }
  return workflow.nodes.some(({ id }) => visit(id));
}

export function unreachableWorkflowNodes(workflow: Workflow): number[] {
  const { adjacent, targets } = graph(workflow);
  const root = workflow.nodes.find(({ id }) => !targets.has(id));
  if (!root) return [];
  const seen = new Set<string>();
  const stack = [root.id];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(adjacent.get(id) ?? []));
  }
  return workflow.nodes.flatMap(({ id }, i) => (seen.has(id) ? [] : [i]));
}
