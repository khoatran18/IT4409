/// <reference types="node" />
import { schoolAdminSample, type Entity, type Workflow } from '@codeflow/schema'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { workflowCode } from '../../../../backend/src/generator/helpers/workflow'
import { runWorkflow, type WorkflowEffects } from './run-workflow'

/**
 * Parity: cùng một workflow chạy bằng trình chạy của preview và bằng code mà generator sinh ra
 * phải cho cùng chuỗi hiệu ứng (gọi API, thông báo, điều hướng, câu hỏi xác nhận). Đây là bảo đảm
 * "preview giống app thật" cho mọi loại node, kể cả những node thêm sau này.
 */
const runtimeSource = readFileSync(join(__dirname, '../../../../backend/src/templates/frontend/src/workflows/runtime.ts.raw'), 'utf8').replace(/^export /gm, '')

const entities: Entity[] = [
  { name: 'Product', ownerOnly: false, fields: [{ name: 'name', type: 'string' }, { name: 'price', type: 'number' }, { name: 'active', type: 'boolean' }] },
]
const payloadTypes = { name: 'string', price: 'number', active: 'boolean' }

type Log = string[]

interface Scenario {
  name: string
  workflow: Workflow
  values?: Record<string, unknown>
  params?: Record<string, unknown>
  confirm?: boolean
  /** Kết quả list của entity Product */
  rows?: Record<string, unknown>[]
}

const rows = [
  { id: 'a', name: 'A', price: 10, active: true },
  { id: 'b', name: 'B', price: 20, active: false },
  { id: 'c', name: 'C', price: 30, active: true },
]

const wf = (nodes: Workflow['nodes'], edges: Workflow['edges'] = []): Workflow => ({ id: 'wf', nodes, edges })
const chain = (...ids: string[]): Workflow['edges'] => ids.slice(1).map((to, i) => ({ from: ids[i], to }))

const scenarios: Scenario[] = [
  {
    name: 'create + thông báo nội suy + navigate',
    values: { name: 'Bút', price: '12' },
    workflow: wf(
      [
        { id: 'a', type: 'callApi', config: { entity: 'Product', op: 'create', payload: ['name={{values.name}}', 'price={{values.price}}', 'active=true'], saveAs: 'p' } },
        { id: 'b', type: 'showMessage', config: { text: 'Đã tạo {{vars.p.name}} giá {{result.price}} #{{result.id}}' } },
        { id: 'c', type: 'navigate', config: { to: '/products' } },
      ],
      chain('a', 'b', 'c'),
    ),
  },
  {
    name: 'condition trên result và vars, nhánh true và false',
    values: { limit: '15' },
    rows,
    workflow: wf(
      [
        { id: 'l', type: 'callApi', config: { entity: 'Product', op: 'list', saveAs: 'all' } },
        { id: 's', type: 'setVariable', config: { name: 'n', value: '{{result.length}}' } },
        { id: 'c', type: 'condition', config: { source: 'vars', field: 'n', operator: 'gt', value: '{{values.limit}}' } },
        { id: 't', type: 'showMessage', config: { text: 'nhiều {{vars.n}}' } },
        { id: 'f', type: 'showMessage', config: { kind: 'info', text: 'ít {{vars.n}}' } },
      ],
      [...chain('l', 's', 'c'), { from: 'c', to: 't', branch: 'true' }, { from: 'c', to: 'f', branch: 'false' }],
    ),
  },
  {
    name: 'confirm Có rồi xóa theo params.id',
    params: { id: 'a' },
    confirm: true,
    workflow: wf(
      [
        { id: 'q', type: 'confirm', config: { text: 'Xóa {{params.id}}?' } },
        { id: 'd', type: 'callApi', config: { entity: 'Product', op: 'delete', idSource: 'param' } },
        { id: 'm', type: 'showMessage', config: { text: 'đã xóa' } },
        { id: 'n', type: 'showMessage', config: { kind: 'info', text: 'đã hủy' } },
      ],
      [{ from: 'q', to: 'd', branch: 'true' }, { from: 'd', to: 'm' }, { from: 'q', to: 'n', branch: 'false' }],
    ),
  },
  {
    name: 'confirm Không đi nhánh hủy',
    params: { id: 'a' },
    confirm: false,
    workflow: wf(
      [
        { id: 'q', type: 'confirm', config: { text: 'Chắc không?' } },
        { id: 'm', type: 'showMessage', config: { text: 'đồng ý' } },
        { id: 'n', type: 'showMessage', config: { kind: 'info', text: 'đã hủy' } },
      ],
      [{ from: 'q', to: 'm', branch: 'true' }, { from: 'q', to: 'n', branch: 'false' }],
    ),
  },
  {
    name: 'forEach cộng dồn, lọc bằng condition trên item, rồi nhánh done',
    rows,
    workflow: wf(
      [
        { id: 'l', type: 'callApi', config: { entity: 'Product', op: 'list' } },
        { id: 'f', type: 'forEach', config: { list: 'result' } },
        { id: 'c', type: 'condition', config: { source: 'item', field: 'price', operator: 'gt', value: '15' } },
        { id: 's', type: 'setVariable', config: { name: 'sum', mode: 'add', value: '{{item.price}}' } },
        { id: 'a', type: 'setVariable', config: { name: 'names', mode: 'append', value: '{{item.name}}' } },
        { id: 'm', type: 'showMessage', config: { text: '{{index}}={{item.name}}' } },
        { id: 'd', type: 'showMessage', config: { text: 'tổng {{vars.sum}} / {{vars.names}} / [{{item.name}}]' } },
      ],
      [
        { from: 'l', to: 'f' },
        { from: 'f', to: 'c', branch: 'body' },
        { from: 'c', to: 's', branch: 'true' },
        { from: 's', to: 'a' },
        { from: 'a', to: 'm' },
        { from: 'f', to: 'd', branch: 'done' },
      ],
    ),
  },
  {
    name: 'forEach xóa từng phần tử bằng idSource item',
    rows,
    workflow: wf(
      [
        { id: 'l', type: 'callApi', config: { entity: 'Product', op: 'list' } },
        { id: 'f', type: 'forEach', config: {} },
        { id: 'x', type: 'callApi', config: { entity: 'Product', op: 'delete', idSource: 'item' } },
      ],
      [{ from: 'l', to: 'f' }, { from: 'f', to: 'x', branch: 'body' }],
    ),
  },
  {
    name: 'forEach lồng nhau trên danh sách từ values',
    values: { a: [1, 2], b: ['x', 'y'] },
    workflow: wf(
      [
        { id: 'f1', type: 'forEach', config: { list: 'values.a' } },
        { id: 'f2', type: 'forEach', config: { list: 'values.b' } },
        { id: 'm', type: 'showMessage', config: { text: '{{item}}/{{index}}' } },
        { id: 'e', type: 'showMessage', config: { text: 'xong trong' } },
      ],
      [{ from: 'f1', to: 'f2', branch: 'body' }, { from: 'f2', to: 'm', branch: 'body' }, { from: 'f2', to: 'e', branch: 'done' }],
    ),
  },
  {
    name: 'forEach trên giá trị không phải mảng',
    values: { rows: 'x' },
    workflow: wf(
      [
        { id: 'f', type: 'forEach', config: { list: 'values.rows' } },
        { id: 'm', type: 'showMessage', config: { text: 'body' } },
        { id: 'd', type: 'showMessage', config: { text: 'done' } },
      ],
      [{ from: 'f', to: 'm', branch: 'body' }, { from: 'f', to: 'd', branch: 'done' }],
    ),
  },
  {
    name: 'lỗi API giữa vòng lặp dừng workflow và báo lỗi',
    rows,
    workflow: wf(
      [
        { id: 'l', type: 'callApi', config: { entity: 'Product', op: 'list' } },
        { id: 'f', type: 'forEach', config: {} },
        { id: 'u', type: 'callApi', config: { entity: 'Product', op: 'get', idSource: 'item' } },
        { id: 'd', type: 'showMessage', config: { text: 'không tới' } },
      ],
      [{ from: 'l', to: 'f' }, { from: 'f', to: 'u', branch: 'body' }, { from: 'f', to: 'd', branch: 'done' }],
    ),
  },
  {
    name: 'thiếu id báo lỗi và không gọi API',
    workflow: wf([{ id: 'g', type: 'callApi', config: { entity: 'Product', op: 'get' } }]),
  },
  {
    name: 'biến sai tên báo lỗi',
    workflow: wf(
      [
        { id: 'v', type: 'setVariable', config: { name: '1x', value: 'a' } },
        { id: 'm', type: 'showMessage', config: { text: 'không tới' } },
      ],
      chain('v', 'm'),
    ),
  },
  {
    name: 'delay rồi tiếp tục',
    workflow: wf(
      [
        { id: 'd', type: 'delay', config: { ms: 1 } },
        { id: 'm', type: 'showMessage', config: { kind: 'error', text: 'sau delay' } },
      ],
      chain('d', 'm'),
    ),
  },
]

/** API giả dùng chung cho cả hai phía; mọi lời gọi được ghi vào `log` với tham số đã chuẩn hóa. */
function fakeApi(log: Log, scenario: Scenario, entity: string) {
  const record = (op: string, ...args: unknown[]) => log.push(`api:${entity}.${op}(${args.map((a) => JSON.stringify(a)).join(',')})`)
  return {
    list: async () => (record('list'), { data: scenario.rows ?? [] }),
    get: async (id: string) => {
      record('get', id)
      if (scenario.name.startsWith('lỗi API')) throw new Error('Không tìm thấy')
      return rows.find((r) => r.id === id) ?? {}
    },
    create: async (input: unknown) => (record('create', input), { id: 'new-1', ...(input as object) }),
    update: async (id: string, input: unknown) => (record('update', id, input), { id, ...(input as object) }),
    remove: async (id: string) => void record('remove', id),
  }
}

async function viaPreview(scenario: Scenario): Promise<Log> {
  const log: Log = []
  const api = fakeApi(log, scenario, 'Product')
  const effects: WorkflowEffects = {
    values: scenario.values ?? {},
    params: scenario.params,
    fieldTypes: () => payloadTypes,
    callApi: async (call) => {
      switch (call.op) {
        case 'list':
          return api.list()
        case 'get':
          return api.get(call.id ?? '')
        case 'create':
          return api.create(call.values)
        case 'update':
          return api.update(call.id ?? '', call.values)
        default:
          return api.remove(call.id ?? '')
      }
    },
    navigate: (to) => log.push(`navigate:${to}`),
    message: (kind, text) => log.push(`message:${kind}:${text}`),
    confirm: async (text) => (log.push(`confirm:${text}`), scenario.confirm ?? true),
    sleep: async () => undefined,
  }
  const run = await runWorkflow(scenario.workflow, effects)
  // Preview.tsx hiện lỗi của workflow bằng thông báo lỗi, giống `catch` trong code sinh ra
  if (!run.ok && run.error) effects.message('error', run.error)
  return log
}

async function viaGenerated(scenario: Scenario): Promise<Log> {
  const log: Log = []
  const source = `
    ${runtimeSource}
    interface WorkflowContext { values: Record<string, unknown>; params?: Record<string, unknown>; navigate: (to: string) => void; message: (kind: string, text: string) => void; confirm: (text: string) => Promise<boolean> }
    declare const api: any;
    function entityApi(name: string) { if (name !== 'Product') throw new Error('Entity "' + name + '" không tồn tại'); return api; }
    function requireId(v: unknown): string { if (v === undefined || v === null || v === '') throw new Error('Thiếu id bản ghi cho workflow'); return String(v); }
    function errorMessage(e: unknown): string { return e instanceof Error ? e.message : String(e); }
    ${workflowCode([scenario.workflow], entities)}
    return workflows;`
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  const workflows = new Function('api', js)(fakeApi(log, scenario, 'Product')) as Record<string, (ctx: unknown) => Promise<void>>
  await workflows[scenario.workflow.id]({
    values: scenario.values ?? {},
    params: scenario.params,
    navigate: (to: string) => log.push(`navigate:${to}`),
    message: (kind: string, text: string) => log.push(`message:${kind}:${text}`),
    confirm: async (text: string) => (log.push(`confirm:${text}`), scenario.confirm ?? true),
  })
  return log
}

describe('parity: preview và code sinh ra cho cùng hiệu ứng', () => {
  it.each(scenarios.map((s) => [s.name, s] as const))('%s', async (_name, scenario) => {
    const preview = await viaPreview(scenario)
    const generated = await viaGenerated(scenario)
    expect(generated).toEqual(preview)
    // đảm bảo kịch bản thật sự làm gì đó (không so hai danh sách rỗng)
    expect(preview.length).toBeGreaterThan(0)
  })

  it('có kịch bản cho mọi loại node', () => {
    const types = new Set(scenarios.flatMap((s) => s.workflow.nodes.map((n) => n.type)))
    expect([...types].sort()).toEqual(['callApi', 'condition', 'confirm', 'delay', 'forEach', 'navigate', 'setVariable', 'showMessage'])
  })

  it('schema mẫu vẫn hợp lệ với entity dùng cho parity', () => {
    expect(schoolAdminSample.entities.length).toBeGreaterThan(0)
  })
})
