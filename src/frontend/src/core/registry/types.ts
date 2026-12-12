// [CodeFlow · frontend Studio]
// Kiểu của registry: định nghĩa prop (string, number, enum, entityRef, fieldList...) và định nghĩa
// component (props, sự kiện, mô tả chỉ dẫn).

/** Mọi loại prop đều có thể bắt buộc và có chú thích (`help`) hiện dưới ô nhập trong panel cấu hình. */
interface PropBase {
  required?: boolean
  help?: string
}

export type FieldKind = 'string' | 'text' | 'number' | 'boolean' | 'date' | 'enum' | 'ref'

export type PropDef =
  | (PropBase & { type: 'string'; default?: string })
  | (PropBase & { type: 'number'; default?: number; min?: number; max?: number })
  | (PropBase & { type: 'boolean'; default?: boolean })
  | (PropBase & { type: 'enum'; options: string[]; default?: string })
  | (PropBase & { type: 'entityRef'; default?: string })
  /** Đường dẫn của một page trong project hoặc trang entity */
  | (PropBase & { type: 'route'; default?: string })
  /** Chọn nhiều field của entity; `includeSystem` thêm createdAt, updatedAt (dùng cho bộ lọc) */
  | (PropBase & { type: 'fieldList'; default?: string[]; includeSystem?: boolean })
  /** Chọn một field của entity; `numeric` chỉ liệt kê field kiểu number, `kinds` giới hạn theo kiểu field */
  | (PropBase & { type: 'field'; default?: string; numeric?: boolean; includeSystem?: boolean; kinds?: FieldKind[] })
  /** Danh sách chuỗi; có `choices` thì chọn từ tập cố định, không thì nhập mỗi dòng một giá trị */
  | (PropBase & { type: 'stringList'; choices?: string[]; default?: string[] })

export type ComponentCategory = 'Layout' | 'Basic' | 'Data'

export interface ComponentDef {
  type: string
  label: string
  props: Record<string, PropDef>
  events: string[]
  container?: boolean
  category?: ComponentCategory
  /** Chỉ dẫn ngắn hiện khi rê chuột vào component ở Palette: để làm gì, khác gì cái khác, ví dụ */
  description?: string
  /** Đường dẫn template sinh JSX, tính từ templates/frontend */
  template: string
}
