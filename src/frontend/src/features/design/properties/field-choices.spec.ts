import type { Entity } from '@codeflow/schema'
import { describe, expect, it } from 'vitest'
import { fieldChoices } from './field-choices'

const entity: Entity = {
  name: 'Order',
  ownerOnly: false,
  fields: [
    { name: 'code', type: 'string' },
    { name: 'total', type: 'number' },
    { name: 'qty', type: 'number' },
  ],
}

describe('fieldChoices', () => {
  it('liệt kê field khai báo', () => {
    expect(fieldChoices(entity)).toEqual(['code', 'total', 'qty'])
  })

  it('numeric chỉ giữ field number và không thêm cột hệ thống', () => {
    expect(fieldChoices(entity, true, true)).toEqual(['total', 'qty'])
  })

  it('includeSystem thêm createdAt và updatedAt cho bộ lọc', () => {
    expect(fieldChoices(entity, false, true)).toEqual(['code', 'total', 'qty', 'createdAt', 'updatedAt'])
  })
})
