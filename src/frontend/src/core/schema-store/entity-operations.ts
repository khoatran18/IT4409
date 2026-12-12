// [CodeFlow · frontend Studio]
// Thao tác thuần trên entity và field (thêm, đổi tên, xóa, tìm tham chiếu) cho tab Data.

import type { ComponentNode, Database, Entity, Field, ProjectSchema } from '@codeflow/schema'
import type { ENTITY_HOOKS } from '@codeflow/schema'
import { useSchemaStore } from './store'

function mapEntities(project: ProjectSchema, name: string, fn: (entity: Entity) => Entity): ProjectSchema {
  return { ...project, entities: project.entities.map((e) => (e.name === name ? fn(e) : e)) }
}

function mapComponents(project: ProjectSchema, fn: (node: ComponentNode) => ComponentNode): ProjectSchema {
  const visit = (node: ComponentNode): ComponentNode => {
    const next = fn(node)
    return next.children ? { ...next, children: next.children.map(visit) } : next
  }
  return { ...project, pages: project.pages.map((p) => ({ ...p, components: p.components.map(visit) })) }
}

function uniqueName(taken: string[], base: string): string {
  const lower = new Set(taken.map((n) => n.toLowerCase()))
  let i = 1
  while (lower.has(`${base}${i}`.toLowerCase())) i++
  return `${base}${i}`
}

export function addEntity(project: ProjectSchema, name?: string): { project: ProjectSchema; name: string } {
  const entityName = name ?? uniqueName(project.entities.map((e) => e.name), 'Entity')
  const entity: Entity = { name: entityName, ownerOnly: false, fields: [] }
  return { project: { ...project, entities: [...project.entities, entity] }, name: entityName }
}

export interface EntityReference {
  entity: string
  field: string
}

/** Các field ref của entity khác đang trỏ tới `name` (field tự tham chiếu không tính). */
export function findEntityReferences(project: ProjectSchema, name: string): EntityReference[] {
  return project.entities.flatMap((e) =>
    e.name === name ? [] : e.fields.filter((f) => f.type === 'ref' && f.entity === name).map((f) => ({ entity: e.name, field: f.name })),
  )
}

/**
 * Xóa entity, quyền của nó và gỡ liên kết `entity`/`columns` ở component đang trỏ tới nó.
 * Entity còn bị field ref của entity khác tham chiếu thì giữ nguyên project: phải xóa field ref trước.
 */
export function removeEntity(project: ProjectSchema, name: string): ProjectSchema {
  if (findEntityReferences(project, name).length > 0) return project
  const permissions = Object.fromEntries(Object.entries(project.permissions).filter(([key]) => key !== name))
  const next = { ...project, entities: project.entities.filter((e) => e.name !== name), permissions }
  return mapComponents(next, (node) => {
    if (node.props.entity !== name) return node
    const props = { ...node.props }
    delete props.entity
    delete props.columns
    return { ...node, props }
  })
}

/** Đổi tên entity và cập nhật quyền, field ref và component đang trỏ tới tên cũ. */
export function renameEntity(project: ProjectSchema, from: string, to: string): ProjectSchema {
  if (from === to) return project
  const permissions = Object.fromEntries(
    Object.entries(project.permissions).map(([key, value]) => [key === from ? to : key, value]),
  )
  const renamed = mapEntities({ ...project, permissions }, from, (e) => ({ ...e, name: to }))
  const next = {
    ...renamed,
    entities: renamed.entities.map((e) => ({
      ...e,
      fields: e.fields.map((f) => (f.type === 'ref' && f.entity === from ? { ...f, entity: to } : f)),
    })),
  }
  return mapComponents(next, (node) =>
    node.props.entity === from ? { ...node, props: { ...node.props, entity: to } } : node,
  )
}

export function setOwnerOnly(project: ProjectSchema, name: string, ownerOnly: boolean): ProjectSchema {
  return mapEntities(project, name, (e) => ({ ...e, ownerOnly }))
}

/** Sự kiện hook phía server của entity: `afterCreate`, `afterUpdate`, `afterDelete`. */
export type EntityHook = (typeof ENTITY_HOOKS)[number]

/** Gắn (hoặc gỡ khi `workflowId` rỗng) workflow chạy phía server cho một sự kiện của entity; gỡ hết thì bỏ khóa `hooks`. */
export function setEntityHook(project: ProjectSchema, name: string, event: EntityHook, workflowId: string | undefined): ProjectSchema {
  return mapEntities(project, name, (e) => {
    const hooks = { ...e.hooks }
    if (workflowId) hooks[event] = workflowId
    else delete hooks[event]
    const { hooks: _old, ...rest } = e
    void _old
    return Object.keys(hooks).length > 0 ? { ...rest, hooks } : rest
  })
}

/** Chọn field làm nhãn khi entity được tham chiếu; `undefined` quay về mặc định (field string đầu tiên). */
export function setDisplayField(project: ProjectSchema, name: string, displayField: string | undefined): ProjectSchema {
  return mapEntities(project, name, (e) => {
    const next = { ...e }
    delete next.displayField
    return displayField ? { ...next, displayField } : next
  })
}

export function addField(project: ProjectSchema, entity: string): ProjectSchema {
  return mapEntities(project, entity, (e) => ({
    ...e,
    fields: [...e.fields, { name: uniqueName(e.fields.map((f) => f.name), 'field'), type: 'string', required: false }],
  }))
}

export function removeField(project: ProjectSchema, entity: string, index: number): ProjectSchema {
  const removed = project.entities.find((e) => e.name === entity)?.fields[index]
  const next = mapEntities(project, entity, (e) => {
    const { displayField, ...rest } = e
    return {
      ...rest,
      ...(displayField && displayField !== removed?.name ? { displayField } : {}),
      fields: e.fields.filter((_, i) => i !== index),
    }
  })
  return removed ? replaceColumn(next, entity, removed.name, null) : next
}

/** `to = null` bỏ cột khỏi các Table đang hiển thị entity. */
function replaceColumn(project: ProjectSchema, entity: string, from: string, to: string | null): ProjectSchema {
  return mapComponents(project, (node) => {
    if (node.props.entity !== entity || !Array.isArray(node.props.columns)) return node
    const columns = (node.props.columns as unknown[]).flatMap((c) => (c !== from ? [c] : to === null ? [] : [to]))
    return { ...node, props: { ...node.props, columns } }
  })
}

/**
 * Sửa field; giá trị `undefined` trong `patch` nghĩa là bỏ thuộc tính.
 * Đổi tên thì cập nhật cột của Table và displayField, đổi kiểu thì bỏ `default`/`options`/`entity` không còn phù hợp;
 * đổi sang ref thì chọn sẵn entity đích đầu tiên khác chính nó (nếu có) và bỏ `unique`/`default`.
 */
export function updateField(project: ProjectSchema, entity: string, index: number, patch: Partial<Field>): ProjectSchema {
  const current = project.entities.find((e) => e.name === entity)?.fields[index]
  if (!current) return project

  const merged: Record<string, unknown> = { ...current, ...patch }
  if (patch.type && patch.type !== current.type) {
    delete merged.default
    if (patch.type === 'enum') merged.options = []
    else delete merged.options
    if (patch.type === 'ref') {
      delete merged.unique
      merged.entity = project.entities.find((e) => e.name !== entity)?.name
    } else delete merged.entity
  }
  for (const key of Object.keys(merged)) if (merged[key] === undefined) delete merged[key]
  const field = merged as unknown as Field

  const renamed = field.name !== current.name
  const next = mapEntities(project, entity, (e) => ({
    ...e,
    ...(renamed && e.displayField === current.name ? { displayField: field.name } : {}),
    fields: e.fields.map((f, i) => (i === index ? field : f)),
  }))
  return renamed ? replaceColumn(next, entity, current.name, field.name) : next
}

export function setDatabase(project: ProjectSchema, database: Database): ProjectSchema {
  return { ...project, meta: { ...project.meta, database } }
}

export function setProjectName(project: ProjectSchema, name: string): ProjectSchema {
  return { ...project, meta: { ...project.meta, name } }
}

/** Áp một thao tác thuần lên project trong store mà không đổi component đang chọn. */
export function updateProject(fn: (project: ProjectSchema) => ProjectSchema): void {
  useSchemaStore.setState((s) => {
    const project = fn(s.project)
    return project === s.project ? s : { project }
  })
}
