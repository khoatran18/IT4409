import type { Entity } from '@codeflow/schema'

/** Tên field chọn được; `numeric` giữ field kiểu number, `includeSystem` thêm cột thời gian hệ thống */
export function fieldChoices(entity: Entity, numeric = false, includeSystem = false): string[] {
  const names = entity.fields.filter((f) => !numeric || f.type === 'number').map((f) => f.name)
  return includeSystem && !numeric ? [...names, 'createdAt', 'updatedAt'] : names
}
