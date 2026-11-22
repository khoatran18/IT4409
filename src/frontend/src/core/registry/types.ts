export type PropDef =
  | { type: 'string'; default?: string; required?: boolean }
  | { type: 'number'; default?: number; required?: boolean; min?: number; max?: number }
  | { type: 'boolean'; default?: boolean; required?: boolean }
  | { type: 'enum'; options: string[]; default?: string; required?: boolean }
  | { type: 'entityRef'; default?: string; required?: boolean }
  /** Đường dẫn của một page trong project hoặc trang entity */
  | { type: 'route'; default?: string; required?: boolean }
  /** Chọn nhiều field của entity; `includeSystem` thêm createdAt, updatedAt (dùng cho bộ lọc) */
  | { type: 'fieldList'; default?: string[]; required?: boolean; includeSystem?: boolean }
  /** Chọn một field của entity; `numeric` chỉ liệt kê field kiểu number */
  | { type: 'field'; default?: string; required?: boolean; numeric?: boolean; includeSystem?: boolean }
  /** Danh sách chuỗi; có `choices` thì chọn từ tập cố định, không thì nhập mỗi dòng một giá trị */
  | { type: 'stringList'; choices?: string[]; default?: string[]; required?: boolean }

export type ComponentCategory = 'Layout' | 'Basic' | 'Data'

export interface ComponentDef {
  type: string
  label: string
  props: Record<string, PropDef>
  events: string[]
  container?: boolean
  category?: ComponentCategory
  /** Đường dẫn template sinh JSX, tính từ templates/frontend */
  template: string
}
