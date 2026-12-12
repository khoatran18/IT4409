// [CodeFlow · frontend Studio]
// Kiểm tra entity và field ngay khi gõ ở tab Data (tên dành riêng, trùng, mặc định sai kiểu), cùng
// luật với bộ sinh code.

import { isSafeKey, LIMITS, numberError, textError, validDate } from '../../shared/validation'
import { entitySchema, fieldSchema, type Entity, type ProjectSchema } from '@codeflow/schema'

export interface DataIssue {
  /** Dạng `entities[0].fields[1].name`, cùng quy ước với kết quả /validate */
  path: string
  message: string
  incomplete?: true
}

/** Khớp luật của generator (schema-validator): tên do hệ thống quản lý và tên model auth của UserApp */
export const RESERVED_FIELD_NAMES = ['id', 'createdAt', 'updatedAt', 'ownerId', 'owner']
export const RESERVED_ENTITY_NAMES = ['User', 'RefreshToken']

export function fieldDefaultError(type: Entity['fields'][number]['type'], value: unknown, options: string[] = []): string | undefined {
  if (value === undefined) return
  if (type === 'ref') return 'Field liên kết không dùng giá trị mặc định'
  if (type === 'boolean') return typeof value === 'boolean' ? undefined : 'Chọn đúng hoặc sai'
  if (type === 'number') return numberError(value, undefined, undefined, false)
  if (typeof value !== 'string') return 'Giá trị mặc định phải là chữ'
  if (type === 'date') return validDate(value) ? undefined : 'Nhập ngày hợp lệ theo dạng YYYY-MM-DD'
  if (type === 'enum') return options.includes(value) ? undefined : 'Giá trị mặc định phải nằm trong lựa chọn'
  return textError(value, type === 'text' ? LIMITS.text : LIMITS.string)
}

const nameRule = entitySchema.shape.name
const fieldNameRule = fieldSchema.shape.name

function checkEntity(entity: Entity, base: string, duplicate: boolean, entities: Entity[], issues: DataIssue[]) {
  const add = (path: string, message: string, incomplete?: true) => issues.push({ path: `${base}${path}`, message, incomplete })

  const parsed = nameRule.safeParse(entity.name)
  if (!parsed.success) add('.name', entity.name === '' ? 'Tên entity không được để trống' : parsed.error.issues[0].message)
  else if (entity.name.length > LIMITS.identifier) add('.name', `Tên entity tối đa ${LIMITS.identifier} ký tự`)
  else if (duplicate) add('.name', `Entity "${entity.name}" bị trùng`)
  else if (RESERVED_ENTITY_NAMES.some((name) => name.toLowerCase() === entity.name.toLowerCase()) || !isSafeKey(entity.name)) add('.name', `Tên entity "${entity.name}" đã dành riêng cho hệ thống`)

  if (entity.displayField !== undefined && entity.displayField !== 'id') {
    const display = entity.fields.find((f) => f.name === entity.displayField)
    if (!display || display.type === 'ref') add('.displayField', `displayField "${entity.displayField}" phải là field thường của ${entity.name}`, true)
  }

  const seen = new Set<string>()
  const lowerNames = new Set(entity.fields.map((f) => f.name.toLowerCase()))
  entity.fields.forEach((field, j) => {
    const at = `.fields[${j}]`
    const nameResult = fieldNameRule.safeParse(field.name)
    if (!nameResult.success) {
      add(`${at}.name`, field.name === '' ? 'Tên field không được để trống' : nameResult.error.issues[0].message)
    } else if (field.name.length > LIMITS.identifier) {
      add(`${at}.name`, `Tên field tối đa ${LIMITS.identifier} ký tự`)
    } else if (RESERVED_FIELD_NAMES.includes(field.name) || !isSafeKey(field.name)) {
      add(`${at}.name`, `Field "${field.name}" do hệ thống quản lý, hãy đổi tên`)
    } else if (seen.has(field.name.toLowerCase())) {
      add(`${at}.name`, `Field "${field.name}" bị trùng`)
    }
    seen.add(field.name.toLowerCase())

    const defaultError = fieldDefaultError(field.type, field.default, field.options)
    if (field.unique && field.type === 'boolean') add(`${at}.unique`, 'Field đúng/sai không dùng Duy nhất')

    if (field.type === 'ref') {
      if (defaultError) add(`${at}.default`, defaultError)
      if (!field.entity) add(`${at}.entity`, 'Chọn entity đích cho field ref', true)
      else if (RESERVED_ENTITY_NAMES.includes(field.entity)) add(`${at}.entity`, `Không thể tham chiếu tới "${field.entity}" của hệ thống`)
      else if (!entities.some((e) => e.name === field.entity)) add(`${at}.entity`, `Entity "${field.entity}" không tồn tại`, true)
      else if (field.entity === entity.name && field.required) add(`${at}.required`, 'Field tự tham chiếu không được bắt buộc', true)
      if (lowerNames.has(`${field.name}Id`.toLowerCase())) {
        add(`${at}.name`, `Cột khóa ngoại "${field.name}Id" trùng với một field khác`)
      }
      return
    }

    if (field.type !== 'enum') {
      if (defaultError) add(`${at}.default`, defaultError)
      return
    }
    const options = field.options ?? []
    if (options.length === 0) add(`${at}.options`, 'Field enum cần ít nhất một lựa chọn', true)
    if (options.length > LIMITS.enumOptions) add(`${at}.options`, `Tối đa ${LIMITS.enumOptions} lựa chọn`)
    options.forEach((option, k) => {
      const format = textError(option, LIMITS.string)
      if (format) add(`${at}.options[${k}]`, format)
      else if (option.trim() === '') add(`${at}.options[${k}]`, 'Lựa chọn không được để trống')
      else if (options.indexOf(option) !== k) add(`${at}.options[${k}]`, `Lựa chọn "${option}" bị trùng`)
    })
    if (defaultError) add(`${at}.default`, defaultError)
  })
}

export function validateEntities(project: ProjectSchema): DataIssue[] {
  const issues: DataIssue[] = []
  const counts = new Map<string, number>()
  for (const e of project.entities) counts.set(e.name.toLowerCase(), (counts.get(e.name.toLowerCase()) ?? 0) + 1)
  project.entities.forEach((entity, i) =>
    checkEntity(entity, `entities[${i}]`, (counts.get(entity.name.toLowerCase()) ?? 0) > 1, project.entities, issues),
  )
  return issues
}
