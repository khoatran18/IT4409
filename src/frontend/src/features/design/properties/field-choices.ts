// [CodeFlow · frontend Studio]
// Tính danh sách field của entity để chọn trong ô thuộc tính (chỉ số, thêm cột hệ thống, theo
// kiểu).

import type { Entity } from '@codeflow/schema'
import type { FieldKind } from '../../../core/registry'

/**
 * Tên field chọn được; `numeric` giữ field kiểu number, `includeSystem` thêm cột thời gian hệ thống,
 * `kinds` (nếu có) chỉ giữ field thuộc các kiểu đó.
 */
export function fieldChoices(entity: Entity, numeric = false, includeSystem = false, kinds?: FieldKind[]): string[] {
  const names = entity.fields.filter((f) => (!numeric || f.type === 'number') && (!kinds || kinds.includes(f.type))).map((f) => f.name)
  return includeSystem && !numeric ? [...names, 'createdAt', 'updatedAt'] : names
}
