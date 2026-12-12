// [CodeFlow · package dùng chung (frontend + backend Studio)]
// Tính tên values.<tên> mà một workflow có thể đọc (theo nơi gắn: ô nhập của trang, dòng bảng,
// hook entity) và tìm các tham chiếu không khớp để gợi ý và cảnh báo.

import { placeholders } from './workflow-runtime';
import type { ComponentNode, ProjectSchema, Workflow, WorkflowNode } from './project-schema';

/**
 * Gợi ý và kiểm tra tên `values.<tên>` của workflow.
 *
 * `values` do nơi gắn workflow quyết định:
 * - sự kiện của trang hoặc của nút, ô nhập: các `bindField` có trên trang đó;
 * - onRowClick của Table, onSubmit của Form, hook của entity: các field của entity (kèm id, createdAt, updatedAt).
 * Workflow gắn ở nhiều nơi thì tên hợp lệ là hợp của các nơi đó. Chưa gắn ở đâu thì không có gì để đối chiếu.
 */

export interface ValueRef {
  nodeId: string;
  /** Tên cấu hình chứa tham chiếu (payload, text, field, idSource...) */
  prop: string;
  name: string;
}

function walk(components: ComponentNode[], visit: (node: ComponentNode) => void) {
  for (const node of components) {
    visit(node);
    if (node.children) walk(node.children, visit);
  }
}

function entityNames(project: ProjectSchema, entityName: unknown): string[] {
  const entity = project.entities.find((e) => e.name === entityName);
  if (!entity) return [];
  const names = ['id', 'createdAt', 'updatedAt'];
  if (entity.ownerOnly) names.push('ownerId');
  for (const field of entity.fields) {
    names.push(field.name);
    // Dòng của bảng trả khóa ngoại dạng <tên>Id cạnh nhãn <tên>
    if (field.type === 'ref') names.push(`${field.name}Id`);
  }
  return names;
}

/** Các nơi đang gắn workflow và tên `values` mỗi nơi cung cấp; rỗng nếu workflow chưa được gắn. */
export function workflowValueSources(project: ProjectSchema, workflowId: string): string[][] {
  const sources: string[][] = [];
  for (const entity of project.entities) {
    if (Object.values(entity.hooks ?? {}).includes(workflowId)) sources.push(entityNames(project, entity.name));
  }
  for (const page of project.pages) {
    const bound = new Set<string>();
    walk(page.components, (node) => {
      if (typeof node.props.bindField === 'string' && node.props.bindField.trim()) bound.add(node.props.bindField);
    });
    if (Object.values(page.events ?? {}).includes(workflowId)) sources.push([...bound]);
    walk(page.components, (node) => {
      for (const [event, id] of Object.entries(node.events ?? {})) {
        if (id !== workflowId) continue;
        const fromEntity = (node.type === 'Table' && event === 'onRowClick') || (node.type === 'Form' && event === 'onSubmit');
        sources.push(fromEntity ? entityNames(project, node.props.entity) : [...bound]);
      }
    });
  }
  return sources;
}

/** Tên `values` có thể dùng trong workflow, theo thứ tự xuất hiện và không trùng. */
export function workflowValueNames(project: ProjectSchema, workflowId: string): string[] {
  return [...new Set(workflowValueSources(project, workflowId).flat())];
}

function firstSegment(path: string): string {
  return path.split('.')[0] ?? '';
}

function refsOfNode(node: WorkflowNode): ValueRef[] {
  const refs: ValueRef[] = [];
  const add = (prop: string, name: string) => name && refs.push({ nodeId: node.id, prop, name });
  for (const [prop, value] of Object.entries(node.config)) {
    const lines = typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
    for (const line of lines) {
      for (const path of placeholders(line)) {
        const [root, name] = path.split('.');
        if (root === 'values' && name) add(prop, name);
      }
    }
  }
  const c = node.config;
  if (node.type === 'condition' && (c.source === undefined || c.source === 'values') && typeof c.field === 'string') {
    add('field', firstSegment(c.field.trim()));
  }
  if (node.type === 'callApi' && ['get', 'update', 'delete'].includes(String(c.op)) && (c.idSource === undefined || c.idSource === 'values')) {
    add('idSource', 'id');
  }
  return refs;
}

/**
 * Các `values.<tên>` mà workflow đọc nhưng không nơi nào gắn nó cung cấp.
 * Rỗng khi workflow chưa được gắn đâu (đã có cảnh báo "chưa được dùng").
 */
export function unknownValueRefs(project: ProjectSchema, workflow: Workflow): ValueRef[] {
  const sources = workflowValueSources(project, workflow.id);
  if (sources.length === 0) return [];
  const known = new Set(sources.flat());
  const seen = new Set<string>();
  return workflow.nodes
    .flatMap(refsOfNode)
    .filter((ref) => !known.has(ref.name))
    .filter((ref) => {
      const key = `${ref.nodeId}|${ref.prop}|${ref.name}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
