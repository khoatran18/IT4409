import { createEmptyProject, schoolAdminSample, shopSample, type ProjectSchema } from '@codeflow/schema'
import { describe, expect, it } from 'vitest'
import {
  addEntity,
  addField,
  findEntityReferences,
  removeEntity,
  removeField,
  renameEntity,
  setDatabase,
  setDisplayField,
  setEntityHook,
  setOwnerOnly,
  updateField,
  updateProject,
} from './entity-operations'
import { useSchemaStore } from './store'

const sample = (): ProjectSchema => structuredClone(schoolAdminSample)

describe('entity-operations', () => {
  it('thêm entity với tên không trùng', () => {
    const a = addEntity(createEmptyProject('t'))
    const b = addEntity(a.project)
    expect([a.name, b.name]).toEqual(['Entity1', 'Entity2'])
    expect(b.project.entities.map((e) => e.name)).toEqual(['Entity1', 'Entity2'])
    expect(addEntity(b.project, 'Book').project.entities[2]).toEqual({ name: 'Book', ownerOnly: false, fields: [] })
  })

  it('xóa entity: bỏ quyền và gỡ entity/columns khỏi component', () => {
    const p = sample()
    const next = removeEntity(p, 'Student')
    expect(next.entities.find((e) => e.name === 'Student')).toBeUndefined()
    expect(next.permissions).not.toHaveProperty('Student')
    const json = JSON.stringify(next.pages)
    expect(json).not.toContain('"entity":"Student"')
    expect(p.entities.some((e) => e.name === 'Student')).toBe(true)
  })

  it('đổi tên entity cập nhật quyền và component', () => {
    const p = sample()
    const next = renameEntity(p, 'Student', 'Pupil')
    expect(next.entities.map((e) => e.name)).toContain('Pupil')
    expect(next.permissions).toHaveProperty('Pupil')
    expect(next.permissions).not.toHaveProperty('Student')
    expect(JSON.stringify(next.pages)).not.toContain('"entity":"Student"')
    expect(JSON.stringify(next.pages)).toContain('"entity":"Pupil"')
    expect(renameEntity(p, 'Student', 'Student')).toBe(p)
  })

  it('công tắc ownerOnly', () => {
    const next = setOwnerOnly(sample(), 'Student', true)
    expect(next.entities.find((e) => e.name === 'Student')?.ownerOnly).toBe(true)
  })

  it('thêm field mặc định và tên không trùng', () => {
    let p = addEntity(createEmptyProject('t'), 'Book').project
    p = addField(addField(p, 'Book'), 'Book')
    expect(p.entities[0].fields).toEqual([
      { name: 'field1', type: 'string', required: false },
      { name: 'field2', type: 'string', required: false },
    ])
  })

  it('đổi kiểu sang enum có options rỗng, rời enum bỏ options và default', () => {
    let p = addField(addEntity(createEmptyProject('t'), 'Book').project, 'Book')
    p = updateField(p, 'Book', 0, { type: 'enum' })
    p = updateField(p, 'Book', 0, { options: ['A', 'B'], default: 'A' })
    expect(p.entities[0].fields[0]).toMatchObject({ type: 'enum', options: ['A', 'B'], default: 'A' })
    p = updateField(p, 'Book', 0, { type: 'number' })
    expect(p.entities[0].fields[0]).toEqual({ name: 'field1', type: 'number', required: false })
  })

  it('undefined trong patch bỏ thuộc tính', () => {
    let p = addField(addEntity(createEmptyProject('t'), 'Book').project, 'Book')
    p = updateField(p, 'Book', 0, { default: 'x', unique: true })
    p = updateField(p, 'Book', 0, { default: undefined })
    expect(p.entities[0].fields[0]).not.toHaveProperty('default')
    expect(p.entities[0].fields[0].unique).toBe(true)
  })

  it('đổi tên và xóa field cập nhật cột của Table', () => {
    const p = sample()
    const tableColumns = (project: ProjectSchema) =>
      JSON.stringify(project.pages).match(/"columns":\[[^\]]*\]/)?.[0]
    const before = tableColumns(p)
    expect(before).toContain('"email"')
    const index = p.entities.find((e) => e.name === 'Student')!.fields.findIndex((f) => f.name === 'email')

    const renamed = updateField(p, 'Student', index, { name: 'mail' })
    expect(tableColumns(renamed)).toContain('"mail"')
    expect(tableColumns(renamed)).not.toContain('"email"')

    const removed = removeField(p, 'Student', index)
    expect(tableColumns(removed)).not.toContain('"email"')
    expect(removed.entities.find((e) => e.name === 'Student')?.fields.map((f) => f.name)).not.toContain('email')
  })

  it('chọn database', () => {
    expect(setDatabase(createEmptyProject('t'), 'mysql').meta.database).toBe('mysql')
  })

  describe('quan hệ ref', () => {
    const shop = (): ProjectSchema => structuredClone(shopSample)
    const orderFields = (p: ProjectSchema) => p.entities.find((e) => e.name === 'Order')!.fields

    it('liệt kê field đang tham chiếu tới entity', () => {
      expect(findEntityReferences(shop(), 'Customer')).toEqual([{ entity: 'Order', field: 'customer' }])
      expect(findEntityReferences(shop(), 'Order')).toEqual([])
    })

    it('không xóa entity còn bị tham chiếu; xóa được sau khi gỡ field ref', () => {
      const p = shop()
      expect(removeEntity(p, 'Customer')).toBe(p)
      const customerIndex = orderFields(p).findIndex((f) => f.name === 'customer')
      const freed = removeField(p, 'Order', customerIndex)
      expect(removeEntity(freed, 'Customer').entities.map((e) => e.name)).toEqual(['Order'])
      expect(removeEntity(p, 'Order').entities.map((e) => e.name)).toEqual(['Customer'])
    })

    it('đổi tên entity đích cập nhật field ref', () => {
      const next = renameEntity(shop(), 'Customer', 'Client')
      expect(orderFields(next).find((f) => f.name === 'customer')?.entity).toBe('Client')
      expect(findEntityReferences(next, 'Client')).toHaveLength(1)
    })

    it('đổi kiểu sang ref chọn sẵn entity khác, bỏ unique/default; rời ref bỏ entity', () => {
      let p = addField(shop(), 'Order')
      const last = orderFields(p).length - 1
      p = updateField(p, 'Order', last, { unique: true, default: 'x' })
      p = updateField(p, 'Order', last, { type: 'ref' })
      expect(orderFields(p)[last]).toEqual({ name: 'field1', type: 'ref', required: false, entity: 'Customer' })
      p = updateField(p, 'Order', last, { entity: 'Order' })
      expect(orderFields(p)[last].entity).toBe('Order')
      p = updateField(p, 'Order', last, { type: 'string' })
      expect(orderFields(p)[last]).toEqual({ name: 'field1', type: 'string', required: false })
    })

    it('displayField: chọn, bỏ, theo đổi tên field và bị gỡ khi xóa field', () => {
      let p = setDisplayField(shop(), 'Customer', 'email')
      expect(p.entities[0].displayField).toBe('email')
      p = updateField(p, 'Customer', 1, { name: 'mail' })
      expect(p.entities[0].displayField).toBe('mail')
      p = removeField(p, 'Customer', 1)
      expect(p.entities[0]).not.toHaveProperty('displayField')
      expect(setDisplayField(shop(), 'Customer', undefined).entities[0]).not.toHaveProperty('displayField')
    })
  })

  it('updateProject ghi vào store, giữ component đang chọn', () => {
    useSchemaStore.setState({ selectedId: 'c9' })
    updateProject((p) => addEntity(p, 'Book').project)
    expect(useSchemaStore.getState().project.entities.at(-1)?.name).toBe('Book')
    expect(useSchemaStore.getState().selectedId).toBe('c9')
    const before = useSchemaStore.getState().project
    updateProject((p) => p)
    expect(useSchemaStore.getState().project).toBe(before)
  })
})

describe('setEntityHook', () => {
  it('gắn hook cho từng sự kiện rồi gỡ; gỡ hết thì bỏ hẳn khóa hooks', () => {
    const a = setEntityHook(sample(), 'Student', 'afterCreate', 'wf1')
    const b = setEntityHook(a, 'Student', 'afterDelete', 'wf2')
    expect(b.entities[0].hooks).toEqual({ afterCreate: 'wf1', afterDelete: 'wf2' })
    const c = setEntityHook(b, 'Student', 'afterCreate', undefined)
    expect(c.entities[0].hooks).toEqual({ afterDelete: 'wf2' })
    const d = setEntityHook(c, 'Student', 'afterDelete', undefined)
    expect('hooks' in d.entities[0]).toBe(false)
  })

  it('không đổi project gốc; entity lạ thì không thay đổi gì', () => {
    const base = sample()
    setEntityHook(base, 'Student', 'afterUpdate', 'wf1')
    expect(base.entities[0].hooks).toBeUndefined()
    expect(setEntityHook(base, 'Ghost', 'afterUpdate', 'wf1').entities).toEqual(base.entities)
  })

  it('đổi tên entity giữ nguyên hooks', () => {
    const hooked = setEntityHook(sample(), 'Student', 'afterCreate', 'wf1')
    expect(renameEntity(hooked, 'Student', 'Pupil').entities[0].hooks).toEqual({ afterCreate: 'wf1' })
  })
})
