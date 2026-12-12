// [CodeFlow · frontend Studio]
// Kiểm tra giá trị prop của component và cấu hình node ngay khi gõ, dùng luật chung từ package
// schema.

import { IDENTIFIER_PATTERN, parseMapping, type WorkflowNode } from '@codeflow/schema'
import { isPageRoute, isSafeKey, LIMITS, numberError, textError } from '../../shared/validation'
import type { PropDef } from './types'

export function propError(def: PropDef, value: unknown): string | undefined {
  if (value === undefined) return
  switch (def.type) {
    case 'number':
      return numberError(value, def.min, def.max)
    case 'boolean':
      return typeof value === 'boolean' ? undefined : 'Chọn bật hoặc tắt'
    case 'enum':
      return typeof value === 'string' && def.options.includes(value) ? undefined : 'Chọn một giá trị trong danh sách'
    case 'stringList':
    case 'fieldList':
      if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) return 'Phải là danh sách chữ'
      if (value.length > LIMITS.enumOptions) return `Tối đa ${LIMITS.enumOptions} mục`
      if (def.type === 'stringList' && def.choices && value.some((item) => !def.choices?.includes(item))) return 'Chọn mục trong danh sách'
      return value.map((item: string) => textError(item, def.type === 'fieldList' ? LIMITS.identifier : LIMITS.string)).find(Boolean)
    default:
      if (typeof value !== 'string') return 'Phải là chữ'
      if (def.type === 'route' && value !== '' && !isPageRoute(value)) return 'Đường dẫn không hợp lệ'
      return textError(value, def.type === 'route' ? LIMITS.pageRoute : def.type === 'string' ? LIMITS.string : LIMITS.identifier)
  }
}

export function workflowPropError(type: WorkflowNode['type'], name: string, def: PropDef, value: unknown): string | undefined {
  const basic = propError(def, value)
  if (basic || value === undefined || value === '') return basic
  if (name === 'payload' && Array.isArray(value) && parseMapping(value).length !== value.length) {
    return 'Mỗi dòng phải có dạng tên=giá trị'
  }
  if (typeof value !== 'string') return
  if (def.type === 'entityRef' || name === 'saveAs' || name === 'name') {
    if (value.length > LIMITS.identifier || !IDENTIFIER_PATTERN.test(value) || /\s/.test(value) || !isSafeKey(value)) {
      return 'Dùng chữ không dấu, số hoặc _, bắt đầu bằng chữ'
    }
  }
  if ((type === 'condition' && name === 'field') || (type === 'forEach' && name === 'list')) {
    if (!/^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*$/.test(value) || /\s/.test(value) || !value.split('.').every(isSafeKey)) {
      return 'Nhập đường dẫn dữ liệu hợp lệ'
    }
  }
}
