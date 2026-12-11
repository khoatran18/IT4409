import { entitySchema, fieldSchema, type Entity, type ProjectSchema } from '@codeflow/schema'

export interface DataIssue {
  /** Dạng `entities[0].fields[1].name`, cùng quy ước với kết quả /validate */
  path: string
  message: string
}

/** Khớp luật của generator (schema-validator): tên do hệ thống quản lý và tên model auth của UserApp */
export const RESERVED_FIELD_NAMES = ['id', 'createdAt', 'updatedAt', 'ownerId', 'owner']
export const RESERVED_ENTITY_NAMES = ['User', 'RefreshToken']

const nameRule = entitySchema.shape.name
const fieldNameRule = fieldSchema.shape.name

function checkEntity(entity: Entity, base: string, duplicate: boolean, entities: Entity[], issues: DataIssue[]) {
  const add = (path: string, message: string) => issues.push({ path: `${base}${path}`, message })

  const parsed = nameRule.safeParse(entity.name)
  if (!parsed.success) add('.name', entity.name === '' ? 'Tên entity không được để trống' : parsed.error.issues[0].message)
  else if (duplicate) add('.name', `Entity "${entity.name}" bị trùng`)
  else if (RESERVED_ENTITY_NAMES.includes(entity.name)) add('.name', `Tên entity "${entity.name}" đã dành riêng cho hệ thống`)

  if (entity.displayField !== undefined && entity.displayField !== 'id') {
    const display = entity.fields.find((f) => f.name === entity.displayField)
    if (!display || display.type === 'ref') add('.displayField', `displayField "${entity.displayField}" phải là field thường của ${entity.name}`)
  }

  const seen = new Set<string>()
  const lowerNames = new Set(entity.fields.map((f) => f.name.toLowerCase()))
  entity.fields.forEach((field, j) => {
    const at = `.fields[${j}]`
    const nameResult = fieldNameRule.safeParse(field.name)
    if (!nameResult.success) {
      add(`${at}.name`, field.name === '' ? 'Tên field không được để trống' : nameResult.error.issues[0].message)
    } else if (RESERVED_FIELD_NAMES.includes(field.name)) {
      add(`${at}.name`, `Field "${field.name}" do hệ thống quản lý, hãy đổi tên`)
    } else if (seen.has(field.name.toLowerCase())) {
      add(`${at}.name`, `Field "${field.name}" bị trùng`)
    }
    seen.add(field.name.toLowerCase())

    if (field.type === 'ref') {
      if (!field.entity) add(`${at}.entity`, 'Chọn entity đích cho field ref')
      else if (RESERVED_ENTITY_NAMES.includes(field.entity)) add(`${at}.entity`, `Không thể tham chiếu tới "${field.entity}" của hệ thống`)
      else if (!entities.some((e) => e.name === field.entity)) add(`${at}.entity`, `Entity "${field.entity}" không tồn tại`)
      else if (field.entity === entity.name && field.required) add(`${at}.required`, 'Field tự tham chiếu không được bắt buộc')
      if (lowerNames.has(`${field.name}Id`.toLowerCase())) {
        add(`${at}.name`, `Cột khóa ngoại "${field.name}Id" trùng với một field khác`)
      }
      return
    }

    if (field.type !== 'enum') return
    const options = field.options ?? []
    if (options.length === 0) add(`${at}.options`, 'Field enum cần ít nhất một lựa chọn')
    options.forEach((option, k) => {
      if (option.trim() === '') add(`${at}.options[${k}]`, 'Lựa chọn không được để trống')
      else if (options.indexOf(option) !== k) add(`${at}.options[${k}]`, `Lựa chọn "${option}" bị trùng`)
    })
    if (typeof field.default === 'string' && !options.includes(field.default)) {
      add(`${at}.default`, `Giá trị mặc định "${field.default}" không nằm trong lựa chọn`)
    }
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
