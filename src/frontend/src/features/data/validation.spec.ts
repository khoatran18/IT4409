import { createEmptyProject, schoolAdminSample, shopSample, type ProjectSchema } from '@codeflow/schema'
import { describe, expect, it } from 'vitest'
import { addEntity, addField, updateField } from '../../core/schema-store'
import { validateEntities } from './validation'

describe('validateEntities', () => {
  it('schema mẫu không có lỗi', () => {
    expect(validateEntities(structuredClone(schoolAdminSample))).toEqual([])
  })

  it('tên entity sai, trùng (không phân biệt hoa thường) và dành riêng', () => {
    let p = createEmptyProject('t')
    p = addEntity(p, '1bad').project
    p = addEntity(p, 'Book').project
    p = addEntity(p, 'book').project
    p = addEntity(p, 'User').project
    expect(validateEntities(p).map((i) => i.path)).toEqual(['entities[0].name', 'entities[1].name', 'entities[2].name', 'entities[3].name'])
    expect(validateEntities(p)[3].message).toContain('dành riêng')
  })

  it('field: tên dành riêng, trùng, rỗng', () => {
    let p = addEntity(createEmptyProject('t'), 'Book').project
    for (let i = 0; i < 4; i++) p = addField(p, 'Book')
    p = updateField(p, 'Book', 0, { name: 'id' })
    p = updateField(p, 'Book', 1, { name: 'title' })
    p = updateField(p, 'Book', 2, { name: 'Title' })
    p = updateField(p, 'Book', 3, { name: '' })
    const issues = validateEntities(p)
    expect(issues.map((i) => i.path)).toEqual([
      'entities[0].fields[0].name',
      'entities[0].fields[2].name',
      'entities[0].fields[3].name',
    ])
    expect(issues[0].message).toContain('do hệ thống quản lý')
  })

  it('enum cần lựa chọn, không rỗng/trùng, default phải thuộc lựa chọn', () => {
    let p = addField(addEntity(createEmptyProject('t'), 'Book').project, 'Book')
    p = updateField(p, 'Book', 0, { type: 'enum' })
    expect(validateEntities(p).map((i) => i.path)).toEqual(['entities[0].fields[0].options'])
    p = updateField(p, 'Book', 0, { options: ['A', '', 'A'], default: 'Z' })
    expect(validateEntities(p).map((i) => i.path)).toEqual([
      'entities[0].fields[0].options[1]',
      'entities[0].fields[0].options[2]',
      'entities[0].fields[0].default',
    ])
  })
})

describe('validateEntities: quan hệ ref', () => {
  const shop = (): ProjectSchema => structuredClone(shopSample)
  const paths = (p: ProjectSchema) => validateEntities(p).map((i) => i.path)

  it('schema có quan hệ hợp lệ không lỗi', () => {
    expect(validateEntities(shop())).toEqual([])
  })

  it('thiếu hoặc sai entity đích', () => {
    const p = shop()
    p.entities[1].fields[1].entity = undefined
    expect(paths(p)).toEqual(['entities[1].fields[1].entity'])
    p.entities[1].fields[1].entity = 'Ghost'
    expect(validateEntities(p)[0].message).toContain('không tồn tại')
    p.entities[1].fields[1].entity = 'User'
    expect(validateEntities(p)[0].message).toContain('của hệ thống')
  })

  it('tự tham chiếu bắt buộc, cột <tên>Id trùng, displayField sai', () => {
    const p = shop()
    p.entities[0].fields.push({ name: 'referrer', type: 'ref', entity: 'Customer', required: true })
    p.entities[1].fields.push({ name: 'customerId', type: 'string' })
    p.entities[0].displayField = 'ghost'
    expect(paths(p).sort()).toEqual(['entities[0].displayField', 'entities[0].fields[2].required', 'entities[1].fields[1].name'])
  })
})
