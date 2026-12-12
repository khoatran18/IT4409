// [CodeFlow · frontend Studio]
// Khai báo 8 node workflow (Call API, Condition, Navigate, Show message, Confirm, Set variable,
// Delay, For each): ô cấu hình, luật kiểm tra, nhánh.

import { MAX_DELAY_MS, SCOPE_ROOTS } from '@codeflow/schema'
import { registerNode } from './nodes'

const IDENTIFIER = /^[A-Za-z][A-Za-z0-9_]*$/
const TEMPLATE_HELP = 'Có thể dùng {{values.tên}}, {{result.field}}, {{vars.tên}}, {{item.field}}, {{params.id}}.'

registerNode({
  type: 'callApi',
  label: 'Call API',
  description: 'Gọi thao tác CRUD của một entity',
  config: {
    entity: { type: 'entityRef', required: true },
    op: { type: 'enum', options: ['list', 'get', 'create', 'update', 'delete'], default: 'create' },
    idSource: {
      type: 'enum',
      options: ['values', 'param', 'item', 'result'],
      default: 'values',
      help: 'Lấy id bản ghi từ: values.id (form), param (dòng vừa bấm), item (phần tử của For each) hoặc result (kết quả gần nhất).',
    },
    payload: {
      type: 'stringList',
      help: `Mỗi dòng một field: tên=giá trị. ${TEMPLATE_HELP} Để trống thì gửi toàn bộ dữ liệu form.`,
    },
    saveAs: { type: 'string', help: 'Lưu kết quả vào biến vars.<tên> để dùng ở các bước sau (kết quả gần nhất luôn có ở result).' },
  },
  hidden: (config) => [
    ...(['get', 'update', 'delete'].includes(String(config.op)) ? [] : ['idSource']),
    ...(['create', 'update'].includes(String(config.op)) ? [] : ['payload']),
  ],
  validate: (config): Record<string, string> => {
    const errors: Record<string, string> = {}
    const saveAs = String(config.saveAs ?? '')
    if (saveAs !== '' && !IDENTIFIER.test(saveAs)) errors.saveAs = 'Chỉ gồm chữ, số, dấu gạch dưới; bắt đầu bằng chữ'
    return errors
  },
})

registerNode({
  type: 'condition',
  label: 'Condition',
  description: 'Rẽ nhánh đúng/sai theo giá trị',
  branches: ['true', 'false'],
  config: {
    source: { type: 'enum', options: [...SCOPE_ROOTS].filter((r) => r !== 'index'), default: 'values' },
    field: { type: 'string', help: 'Tên field hoặc đường dẫn, ví dụ price hoặc address.city. Để trống thì so chính giá trị nguồn.' },
    operator: { type: 'enum', options: ['eq', 'neq', 'gt', 'lt', 'contains', 'empty'], default: 'eq' },
    value: { type: 'string', help: `Giá trị so sánh. ${TEMPLATE_HELP}` },
  },
  hidden: (config) => (config.operator === 'empty' ? ['value'] : []),
  validate: (config): Record<string, string> => {
    const errors: Record<string, string> = {}
    if (config.operator !== 'empty' && !String(config.value ?? '').trim()) errors.value = 'Bắt buộc'
    if ((config.source === 'values' || config.source === 'params') && !String(config.field ?? '').trim()) errors.field = 'Bắt buộc'
    return errors
  },
})

registerNode({
  type: 'navigate',
  label: 'Navigate',
  description: 'Chuyển sang trang khác',
  config: { to: { type: 'route', required: true } },
})

registerNode({
  type: 'showMessage',
  label: 'Show message',
  description: 'Hiện thông báo',
  config: {
    kind: { type: 'enum', options: ['success', 'error', 'info'], default: 'success' },
    text: { type: 'string', required: true, help: `Nội dung thông báo. ${TEMPLATE_HELP}` },
  },
})

registerNode({
  type: 'confirm',
  label: 'Confirm',
  description: 'Hỏi người dùng Có/Không rồi rẽ nhánh',
  branches: ['true', 'false'],
  branchLabels: { true: 'Có', false: 'Không' },
  config: {
    text: { type: 'string', required: true, default: 'Bạn chắc chắn chứ?', help: `Câu hỏi hiển thị. ${TEMPLATE_HELP}` },
  },
})

registerNode({
  type: 'setVariable',
  label: 'Set variable',
  description: 'Gán, cộng dồn hoặc thêm giá trị vào biến',
  config: {
    name: { type: 'string', required: true, help: 'Tên biến, dùng lại bằng {{vars.tên}}.' },
    value: { type: 'string', help: `Giá trị. Nếu chỉ gồm một {{...}} thì giữ nguyên kiểu (số, boolean). ${TEMPLATE_HELP}` },
    mode: {
      type: 'enum',
      options: ['set', 'add', 'append'],
      default: 'set',
      help: 'set: gán; add: cộng số vào biến; append: thêm vào danh sách.',
    },
  },
  validate: (config): Record<string, string> =>
    IDENTIFIER.test(String(config.name ?? '')) || config.name === undefined || config.name === ''
      ? {}
      : { name: 'Chỉ gồm chữ, số, dấu gạch dưới; bắt đầu bằng chữ' },
})

registerNode({
  type: 'delay',
  label: 'Delay',
  description: 'Chờ một khoảng thời gian',
  config: {
    ms: { type: 'number', required: true, default: 500, min: 0, max: MAX_DELAY_MS, help: `Mili giây, tối đa ${MAX_DELAY_MS}.` },
  },
})

registerNode({
  type: 'forEach',
  label: 'For each',
  description: 'Lặp qua từng phần tử của một danh sách',
  branches: ['body', 'done'],
  branchLabels: { body: 'Lặp', done: 'Xong' },
  config: {
    list: {
      type: 'string',
      default: 'result',
      help: 'Đường dẫn tới danh sách: result (sau Call API list), vars.tên... Trong nhánh "Lặp" dùng {{item.field}} và {{index}}. Tối đa 1000 phần tử.',
    },
  },
  validate: (config): Record<string, string> => {
    const list = String(config.list ?? 'result')
    const root = list.split('.')[0]
    return (SCOPE_ROOTS as readonly string[]).includes(root) && /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)*$/.test(list)
      ? {}
      : { list: `Đường dẫn phải bắt đầu bằng ${SCOPE_ROOTS.join(', ')}` }
  },
})
