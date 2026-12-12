// [CẢ HAI: CodeFlow (Studio) và UserApp (zip)]
// Runtime dùng chung của workflow: nội suy {{...}}, điều kiện, biến, danh sách lặp. Studio dùng để
// chạy Xem trước; bộ sinh code chép NGUYÊN VĂN file này vào app sinh ra (workflows/runtime.ts), nên
// hai nơi chạy giống hệt nhau. Sửa ở đây thì bản .raw trong templates phải sửa theo (có test canh).

/**
 * Runtime dùng chung của workflow: nội suy `{{...}}`, điều kiện, biến, danh sách lặp.
 *
 * Nguồn duy nhất cho cả Studio (preview) lẫn app sinh ra. Generator chép NGUYÊN VĂN file này vào
 * `templates/frontend/src/workflows/runtime.ts`; test `runtime-sync` báo lỗi nếu hai bản lệch nhau.
 * Không import gì và chỉ dùng cú pháp chạy được ở mọi nơi (trình duyệt, Node, jsdom).
 */

/** Dữ liệu một lần chạy workflow; template `{{values.name}}`, `{{result.id}}`... đọc từ đây. */
export interface WorkflowScope {
  /** Giá trị các ô nhập của trang hoặc dữ liệu form */
  values: Record<string, unknown>
  /** Tham số của sự kiện, ví dụ `id` của dòng vừa bấm trong Table */
  params?: Record<string, unknown>
  /** Kết quả của node Call API gần nhất */
  result?: unknown
  /** Biến do node Set variable tạo */
  vars: Record<string, unknown>
  /** Phần tử hiện tại khi ở trong nhánh body của For each */
  item?: unknown
  /** Vị trí (từ 0) của phần tử hiện tại */
  index?: number
}

export const SCOPE_ROOTS = ['values', 'params', 'result', 'vars', 'item', 'index'] as const

/** Số vòng lặp tối đa của một node For each. */
export const MAX_LOOP = 1000
/** Thời gian chờ tối đa của node Delay (mili giây). */
export const MAX_DELAY_MS = 10000
/** Số node tối đa một lần chạy (kể cả lặp) trước khi coi là chạy vô hạn. */
export const MAX_STEPS = 5000

const PATH = '[A-Za-z_][A-Za-z0-9_]*(?:\\.[A-Za-z0-9_]+)*'
const PLACEHOLDER = new RegExp(`\\{\\{\\s*(${PATH})\\s*\\}\\}`, 'g')
const WHOLE = new RegExp(`^\\s*\\{\\{\\s*(${PATH})\\s*\\}\\}\\s*$`)

/** Các đường dẫn `{{...}}` xuất hiện trong chuỗi (để validator kiểm tra gốc hợp lệ). */
export function placeholders(template: string): string[] {
  return [...template.matchAll(PLACEHOLDER)].map((match) => match[1])
}

/** Đọc `a.b.c` trong đối tượng; chỉ đi qua thuộc tính của chính nó nên `constructor`, `__proto__` không lộ ra. */
export function getPath(source: unknown, path: string): unknown {
  let current: unknown = source
  for (const key of path.split('.')) {
    if (current === null || typeof current !== 'object') return undefined
    if (!Object.prototype.hasOwnProperty.call(current, key)) return undefined
    current = (current as Record<string, unknown>)[key]
  }
  return current
}

function toText(value: unknown): string {
  if (value === undefined || value === null) return ''
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

/** Thay mọi `{{path}}` bằng giá trị trong scope; không có giá trị thì thành chuỗi rỗng. */
export function interpolate(template: string, scope: WorkflowScope): string {
  return template.replace(PLACEHOLDER, (_match, path: string) => toText(getPath(scope, path)))
}

/** Giá trị gán cho field/biến: nếu cả chuỗi chỉ là một `{{path}}` thì giữ nguyên kiểu (số, boolean, đối tượng). */
export function resolveValue(template: unknown, scope: WorkflowScope): unknown {
  if (typeof template !== 'string') return template
  const whole = WHOLE.exec(template)
  return whole ? getPath(scope, whole[1]) : interpolate(template, scope)
}

/** Tách danh sách `field=giá trị`; dòng sai cú pháp bị bỏ qua. */
export function parseMapping(lines: unknown): [string, string][] {
  if (!Array.isArray(lines)) return []
  const pairs: [string, string][] = []
  for (const line of lines) {
    if (typeof line !== 'string') continue
    const at = line.indexOf('=')
    const field = at > 0 ? line.slice(0, at).trim() : ''
    if (/^[A-Za-z][A-Za-z0-9_]*$/.test(field)) pairs.push([field, line.slice(at + 1).trim()])
  }
  return pairs
}

/** Ép chuỗi về kiểu của field đích (ô nhập luôn cho chuỗi): number và boolean; giá trị không ép được thì giữ nguyên. */
function coerce(value: unknown, type: string | undefined): unknown {
  if (typeof value !== 'string') return value
  if (type === 'number' && value.trim() !== '' && !Number.isNaN(Number(value))) return Number(value)
  if (type === 'boolean' && (value === 'true' || value === 'false')) return value === 'true'
  return value
}

/**
 * Dữ liệu gửi đi của Call API: có ánh xạ thì chỉ gửi các field được ánh xạ (ép kiểu theo `types`, tên field -> kiểu),
 * không thì gửi cả `values`.
 */
export function buildPayload(mapping: unknown, scope: WorkflowScope, types: Record<string, string> = {}): Record<string, unknown> {
  const pairs = parseMapping(mapping)
  if (pairs.length === 0) return scope.values
  const payload: Record<string, unknown> = {}
  for (const [field, template] of pairs) payload[field] = coerce(resolveValue(template, scope), types[field])
  return payload
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)
}

/** Id bản ghi cho get/update/delete của Call API: `values.id` (mặc định), `params.id`, `item.id` hoặc `result.id`. */
export function recordId(source: unknown, scope: WorkflowScope): string | undefined {
  const holder =
    source === 'param' ? scope.params : source === 'item' ? scope.item : source === 'result' ? scope.result : scope.values
  const id = getPath(holder, 'id')
  return isEmpty(id) ? undefined : String(id)
}

export interface ConditionConfig {
  source?: unknown
  field?: unknown
  operator?: unknown
  value?: unknown
}

/**
 * Đánh giá node Condition. `source` chọn gốc dữ liệu (values, result, vars, params, item), `field` là đường dẫn
 * trong gốc đó (để trống thì lấy chính gốc), `value` có thể chứa `{{...}}` để so sánh với biến khác.
 */
export function matches(config: ConditionConfig, scope: WorkflowScope): boolean {
  const root = typeof config.source === 'string' && (SCOPE_ROOTS as readonly string[]).includes(config.source) ? config.source : 'values'
  const base = getPath(scope, root)
  const field = String(config.field ?? '')
  const actual = field === '' ? base : getPath(base, field)
  const expected = resolveValue(config.value, scope)
  switch (config.operator) {
    case 'neq':
      return String(actual ?? '') !== String(expected ?? '')
    case 'gt':
      return !isEmpty(actual) && Number(actual) > Number(expected)
    case 'lt':
      return !isEmpty(actual) && Number(actual) < Number(expected)
    case 'contains':
      return String(actual ?? '').includes(String(expected ?? ''))
    case 'empty':
      return isEmpty(actual)
    default:
      return String(actual ?? '') === String(expected ?? '')
  }
}

export interface VariableConfig {
  name?: unknown
  value?: unknown
  mode?: unknown
}

/** Áp node Set variable: `set` gán, `add` cộng số, `append` thêm vào danh sách. */
export function assignVariable(vars: Record<string, unknown>, config: VariableConfig, scope: WorkflowScope): void {
  const name = String(config.name ?? '')
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || name === '__proto__') throw new Error(`Tên biến "${name}" không hợp lệ`)
  const value = resolveValue(config.value, scope)
  if (config.mode === 'add') {
    const sum = Number(vars[name] ?? 0) + Number(value ?? 0)
    if (Number.isNaN(sum)) throw new Error(`Không cộng được vào biến "${name}": giá trị không phải số`)
    vars[name] = sum
  } else if (config.mode === 'append') {
    vars[name] = [...(Array.isArray(vars[name]) ? (vars[name] as unknown[]) : []), value]
  } else {
    vars[name] = value
  }
}

/** Danh sách để For each lặp: lấy theo đường dẫn trong scope (mặc định `result`); không phải mảng thì coi như rỗng. */
export function listOf(path: unknown, scope: WorkflowScope): unknown[] {
  const value = getPath(scope, typeof path === 'string' && path !== '' ? path : 'result')
  return Array.isArray(value) ? value.slice(0, MAX_LOOP) : []
}

/** Chặn workflow chạy vô hạn: gọi mỗi bước, quá `max` bước thì ném lỗi. */
export function createStepGuard(max: number = MAX_STEPS): () => void {
  let count = 0
  return () => {
    if (++count > max) throw new Error('Workflow chạy quá nhiều bước (có vòng lặp?)')
  }
}

/** Thời gian chờ hợp lệ của node Delay. */
export function delayMs(value: unknown): number {
  const ms = Number(value)
  return Number.isFinite(ms) && ms > 0 ? Math.min(ms, MAX_DELAY_MS) : 0
}
