import type { Workflow } from '@codeflow/schema'
import { inventorySample, MAX_STEPS } from '@codeflow/schema'
import { describe, expect, it } from 'vitest'
import { runWorkflow, type WorkflowEffects } from './run-workflow'
import { simulateApi } from './sample-api'

function effects(overrides: Partial<WorkflowEffects> = {}): WorkflowEffects & { log: string[] } {
  const log: string[] = []
  return {
    log,
    values: {},
    callApi: async (call) => {
      log.push(`api:${call.op}:${call.entity}:${call.id ?? ''}`)
      return { ok: true, id: 'r1', status: 'active' }
    },
    navigate: (to) => log.push(`nav:${to}`),
    message: (kind, text) => log.push(`msg:${kind}:${text}`),
    ...overrides,
  }
}

const flow: Workflow = {
  id: 'wf1',
  nodes: [
    { id: 'n1', type: 'callApi', config: { entity: 'Product', op: 'create' } },
    { id: 'n2', type: 'condition', config: { source: 'result', field: 'ok', operator: 'eq', value: 'true' } },
    { id: 'n3', type: 'showMessage', config: { kind: 'success', text: 'Xong' } },
    { id: 'n4', type: 'navigate', config: { to: '/products' } },
    { id: 'n5', type: 'showMessage', config: { kind: 'error', text: 'Hỏng' } },
  ],
  edges: [
    { from: 'n1', to: 'n2' },
    { from: 'n2', to: 'n3', branch: 'true' },
    { from: 'n3', to: 'n4' },
    { from: 'n2', to: 'n5', branch: 'false' },
  ],
}

describe('runWorkflow', () => {
  it('chạy tuần tự và đi nhánh true của condition', async () => {
    const fx = effects()
    const run = await runWorkflow(flow, fx)
    expect(run.ok).toBe(true)
    expect(fx.log).toEqual(['api:create:Product:', 'msg:success:Xong', 'nav:/products'])
    expect(run.steps.map((s) => s.nodeId)).toEqual(['n1', 'n2', 'n3', 'n4'])
    expect(run.steps[1].branch).toBe('true')
  })

  it('đi nhánh false khi điều kiện sai', async () => {
    const fx = effects({ callApi: async () => ({ ok: false }) })
    await runWorkflow(flow, fx)
    expect(fx.log).toEqual(['msg:error:Hỏng'])
  })

  it('condition thiếu nhánh được chọn thì dừng ở đó', async () => {
    const half: Workflow = { ...flow, edges: flow.edges.filter((e) => e.branch !== 'false') }
    const fx = effects({ callApi: async () => ({ ok: false }) })
    const run = await runWorkflow(half, fx)
    expect(run.ok).toBe(true)
    expect(fx.log).toEqual([])
  })

  it('callApi dùng id từ values hoặc param', async () => {
    const wf: Workflow = { id: 'w', nodes: [{ id: 'n1', type: 'callApi', config: { entity: 'Product', op: 'get', idSource: 'param' } }], edges: [] }
    const a = effects({ values: { id: 'v1' }, params: { id: 'p1' } })
    await runWorkflow(wf, a)
    expect(a.log).toEqual(['api:get:Product:p1'])
    const b = effects({ values: { id: 'v1' }, params: { id: 'p1' } })
    await runWorkflow({ ...wf, nodes: [{ ...wf.nodes[0], config: { ...wf.nodes[0].config, idSource: 'values' } }] }, b)
    expect(b.log).toEqual(['api:get:Product:v1'])
  })

  it('lỗi của callApi dừng workflow và được báo, không ném ngoại lệ', async () => {
    const fx = effects({ callApi: async () => Promise.reject(new Error('Mất mạng')) })
    const run = await runWorkflow(flow, fx)
    expect(run).toEqual({ ok: false, steps: [{ nodeId: 'n1', error: 'Mất mạng' }], error: 'Mất mạng' })
    expect(fx.log).toEqual([])
  })

  it('workflow có vòng lặp bị chặn sau số bước tối đa', async () => {
    const wf: Workflow = {
      id: 'w',
      nodes: ['s', 'a', 'b'].map((id) => ({ id, type: 'showMessage' as const, config: { text: id } })),
      edges: [{ from: 's', to: 'a' }, { from: 'a', to: 'b' }, { from: 'b', to: 'a' }],
    }
    const run = await runWorkflow(wf, effects())
    expect(run.ok).toBe(false)
    expect(run.error).toMatch(/quá nhiều bước/)
    expect(run.steps).toHaveLength(MAX_STEPS + 1)
  })

  it('workflow rỗng chạy xong không làm gì', async () => {
    expect(await runWorkflow({ id: 'w', nodes: [], edges: [] }, effects())).toEqual({ ok: true, steps: [] })
  })
})

describe('simulateApi', () => {
  const call = (op: string, id?: string, values: Record<string, unknown> = {}) => simulateApi(inventorySample, { entity: 'Product', op, id, values })

  it('list, get, create, update, delete trên dữ liệu mẫu', async () => {
    expect(await call('list')).toMatchObject({ data: expect.any(Array), meta: { total: 23 } })
    expect(await call('get', 'sample-2')).toMatchObject({ id: 'sample-2', name: 'name 2' })
    expect(await call('create', undefined, { name: 'Mới' })).toEqual({ name: 'Mới', id: 'sample-new' })
    expect(await call('update', 'sample-1', { name: 'Đổi' })).toMatchObject({ id: 'sample-1', name: 'Đổi' })
    expect(await call('delete', 'sample-1')).toBeUndefined()
  })

  it('báo lỗi khi thiếu id, id lạ hoặc entity lạ', async () => {
    await expect(call('get')).rejects.toThrow(/Thiếu id/)
    await expect(call('get', 'zzz')).rejects.toThrow(/Không tìm thấy/)
    await expect(simulateApi(inventorySample, { entity: 'Ghost', op: 'list', values: {} })).rejects.toThrow(/Ghost/)
  })
})

describe('nội suy, biến và Call API nâng cao', () => {
  const wf = (nodes: Workflow['nodes'], edges: Workflow['edges'] = []): Workflow => ({ id: 'w', nodes, edges })
  const chain = (ids: string[]): Workflow['edges'] => ids.slice(1).map((to, i) => ({ from: ids[i], to }))

  it('showMessage chèn giá trị từ values, result và vars', async () => {
    const fx = effects({ values: { name: 'An' }, callApi: async () => ({ id: 42 }) })
    const nodes: Workflow['nodes'] = [
      { id: 'a', type: 'callApi', config: { entity: 'Product', op: 'create', saveAs: 'created' } },
      { id: 'b', type: 'showMessage', config: { text: 'Đã tạo {{values.name}} #{{result.id}} / {{vars.created.id}}' } },
    ]
    await runWorkflow(wf(nodes, chain(['a', 'b'])), fx)
    expect(fx.log).toEqual(['msg:success:Đã tạo An #42 / 42'])
  })

  it('callApi create gửi payload ánh xạ và giữ kiểu số', async () => {
    const sent: unknown[] = []
    const fx = effects({ values: { qty: 3, title: 'Bút' }, callApi: async (call) => (sent.push(call.values), {}) })
    const node: Workflow['nodes'][number] = {
      id: 'a',
      type: 'callApi',
      config: { entity: 'Product', op: 'create', payload: ['name=Mua {{values.title}}', 'quantity={{values.qty}}'] },
    }
    await runWorkflow(wf([node]), fx)
    expect(sent).toEqual([{ name: 'Mua Bút', quantity: 3 }])
  })

  it('callApi không có payload gửi nguyên values; get/delete không dùng payload', async () => {
    const sent: unknown[] = []
    const fx = effects({ values: { id: 'x', a: 1 }, callApi: async (call) => (sent.push(call.values), {}) })
    await runWorkflow(wf([{ id: 'a', type: 'callApi', config: { entity: 'P', op: 'create' } }]), fx)
    await runWorkflow(wf([{ id: 'a', type: 'callApi', config: { entity: 'P', op: 'delete', payload: ['z=1'] } }]), fx)
    expect(sent).toEqual([{ id: 'x', a: 1 }, { id: 'x', a: 1 }])
  })

  it('idSource lấy id từ result hoặc item', async () => {
    const fx = effects()
    fx.callApi = async (call) => {
      fx.log.push(`api:${call.op}:${call.entity}:${call.id ?? ''}`)
      return call.op === 'create' ? { id: 'new1' } : {}
    }
    const nodes: Workflow['nodes'] = [
      { id: 'a', type: 'callApi', config: { entity: 'P', op: 'create' } },
      { id: 'b', type: 'callApi', config: { entity: 'P', op: 'get', idSource: 'result' } },
    ]
    await runWorkflow(wf(nodes, chain(['a', 'b'])), fx)
    expect(fx.log).toEqual(['api:create:P:', 'api:get:P:new1'])
  })

  it('setVariable set/add/append rồi condition đọc vars', async () => {
    const fx = effects()
    const nodes: Workflow['nodes'] = [
      { id: 'a', type: 'setVariable', config: { name: 'n', value: '5' } },
      { id: 'b', type: 'setVariable', config: { name: 'n', mode: 'add', value: '2' } },
      { id: 'c', type: 'condition', config: { source: 'vars', field: 'n', operator: 'eq', value: '7' } },
      { id: 'd', type: 'showMessage', config: { text: 'n={{vars.n}}' } },
    ]
    const edges: Workflow['edges'] = [...chain(['a', 'b', 'c']), { from: 'c', to: 'd', branch: 'true' }]
    const run = await runWorkflow(wf(nodes, edges), fx)
    expect(run.ok).toBe(true)
    expect(fx.log).toEqual(['msg:success:n=7'])
  })

  it('lỗi biến (cộng giá trị không phải số) dừng workflow và chỉ đúng node', async () => {
    const nodes: Workflow['nodes'] = [{ id: 'a', type: 'setVariable', config: { name: 'n', mode: 'add', value: 'abc' } }]
    const run = await runWorkflow(wf(nodes), effects())
    expect(run).toMatchObject({ ok: false, error: expect.stringContaining('không phải số') })
    expect(run.steps.at(-1)?.nodeId).toBe('a')
  })
})

describe('Confirm và Delay', () => {
  const nodes: Workflow['nodes'] = [
    { id: 'a', type: 'confirm', config: { text: 'Xóa {{values.name}}?' } },
    { id: 'b', type: 'showMessage', config: { text: 'Đã xóa' } },
    { id: 'c', type: 'showMessage', config: { kind: 'info', text: 'Đã hủy' } },
  ]
  const edges: Workflow['edges'] = [
    { from: 'a', to: 'b', branch: 'true' },
    { from: 'a', to: 'c', branch: 'false' },
  ]
  const flow: Workflow = { id: 'w', nodes, edges }

  it('Có đi nhánh true, câu hỏi được nội suy', async () => {
    const asked: string[] = []
    const fx = effects({ values: { name: 'An' }, confirm: async (text) => (asked.push(text), true) })
    const run = await runWorkflow(flow, fx)
    expect(asked).toEqual(['Xóa An?'])
    expect(fx.log).toEqual(['msg:success:Đã xóa'])
    expect(run.steps[0].branch).toBe('true')
  })

  it('Không đi nhánh false', async () => {
    const fx = effects({ confirm: async () => false })
    await runWorkflow(flow, fx)
    expect(fx.log).toEqual(['msg:info:Đã hủy'])
  })

  it('không có hàm confirm thì coi như Có', async () => {
    const fx = effects()
    await runWorkflow(flow, fx)
    expect(fx.log).toEqual(['msg:success:Đã xóa'])
  })

  it('Delay gọi sleep với thời gian đã chặn trong khoảng cho phép', async () => {
    const waits: number[] = []
    const fx = effects({ sleep: async (ms) => void waits.push(ms) })
    const delays = (ms: unknown): Workflow => ({ id: 'w', nodes: [{ id: 'a', type: 'delay', config: { ms } }], edges: [] })
    await runWorkflow(delays(300), fx)
    await runWorkflow(delays(10 ** 9), fx)
    await runWorkflow(delays('abc'), fx)
    expect(waits).toEqual([300, 10000, 0])
  })
})

describe('For each', () => {
  const rows = [{ id: 'a', name: 'A', price: 10 }, { id: 'b', name: 'B', price: 20 }]
  /** callApi giả: list trả danh sách mẫu, mọi thao tác đều được ghi vào log như `effects()` mặc định */
  const withList = () => {
    const fx = effects()
    fx.callApi = async (call) => {
      fx.log.push(`api:${call.op}:${call.entity}:${call.id ?? ''}`)
      return call.op === 'list' ? rows : {}
    }
    return fx
  }

  it('lặp nhánh body cho từng phần tử rồi chạy nhánh done', async () => {
    const nodes: Workflow['nodes'] = [
      { id: 'l', type: 'callApi', config: { entity: 'P', op: 'list' } },
      { id: 'f', type: 'forEach', config: { list: 'result' } },
      { id: 'm', type: 'showMessage', config: { text: '{{index}}:{{item.name}}' } },
      { id: 's', type: 'setVariable', config: { name: 'total', mode: 'add', value: '{{item.price}}' } },
      { id: 'd', type: 'showMessage', config: { text: 'Tổng {{vars.total}}' } },
    ]
    const edges: Workflow['edges'] = [
      { from: 'l', to: 'f' },
      { from: 'f', to: 'm', branch: 'body' },
      { from: 'm', to: 's' },
      { from: 'f', to: 'd', branch: 'done' },
    ]
    const fx = withList()
    const run = await runWorkflow({ id: 'w', nodes, edges }, fx)
    expect(run.ok).toBe(true)
    expect(fx.log).toEqual(['api:list:P:', 'msg:success:0:A', 'msg:success:1:B', 'msg:success:Tổng 30'])
    expect(run.steps.find((s) => s.nodeId === 'f')?.iterations).toBe(2)
    expect(run.steps.filter((s) => s.nodeId === 'm').map((s) => s.index)).toEqual([0, 1])
  })

  it('xóa từng phần tử bằng idSource item', async () => {
    const nodes: Workflow['nodes'] = [
      { id: 'l', type: 'callApi', config: { entity: 'P', op: 'list' } },
      { id: 'f', type: 'forEach', config: {} },
      { id: 'x', type: 'callApi', config: { entity: 'P', op: 'delete', idSource: 'item' } },
    ]
    const edges: Workflow['edges'] = [{ from: 'l', to: 'f' }, { from: 'f', to: 'x', branch: 'body' }]
    const fx = withList()
    await runWorkflow({ id: 'w', nodes, edges }, fx)
    expect(fx.log).toEqual(['api:list:P:', 'api:delete:P:a', 'api:delete:P:b'])
  })

  it('condition trong body lọc theo phần tử; item không rò ra ngoài vòng lặp', async () => {
    const nodes: Workflow['nodes'] = [
      { id: 'l', type: 'callApi', config: { entity: 'P', op: 'list' } },
      { id: 'f', type: 'forEach', config: {} },
      { id: 'c', type: 'condition', config: { source: 'item', field: 'price', operator: 'gt', value: '15' } },
      { id: 'm', type: 'showMessage', config: { text: 'đắt: {{item.name}}' } },
      { id: 'd', type: 'showMessage', config: { text: 'xong [{{item.name}}] [{{index}}]' } },
    ]
    const edges: Workflow['edges'] = [
      { from: 'l', to: 'f' },
      { from: 'f', to: 'c', branch: 'body' },
      { from: 'c', to: 'm', branch: 'true' },
      { from: 'f', to: 'd', branch: 'done' },
    ]
    const fx = withList()
    await runWorkflow({ id: 'w', nodes, edges }, fx)
    expect(fx.log).toEqual(['api:list:P:', 'msg:success:đắt: B', 'msg:success:xong [] []'])
  })

  it('danh sách rỗng hoặc không phải mảng bỏ qua body, vẫn chạy done', async () => {
    const nodes: Workflow['nodes'] = [
      { id: 'f', type: 'forEach', config: { list: 'vars.none' } },
      { id: 'm', type: 'showMessage', config: { text: 'body' } },
      { id: 'd', type: 'showMessage', config: { text: 'done' } },
    ]
    const edges: Workflow['edges'] = [{ from: 'f', to: 'm', branch: 'body' }, { from: 'f', to: 'd', branch: 'done' }]
    const fx = effects()
    await runWorkflow({ id: 'w', nodes, edges }, fx)
    expect(fx.log).toEqual(['msg:success:done'])
  })

  it('For each lồng nhau và lỗi trong body dừng cả workflow', async () => {
    const nodes: Workflow['nodes'] = [
      { id: 'a', type: 'setVariable', config: { name: 'rows', mode: 'append', value: '1' } },
      { id: 'b', type: 'setVariable', config: { name: 'rows', mode: 'append', value: '2' } },
      { id: 'f1', type: 'forEach', config: { list: 'vars.rows' } },
      { id: 'f2', type: 'forEach', config: { list: 'vars.rows' } },
      { id: 'm', type: 'showMessage', config: { text: '{{item}}' } },
    ]
    const edges: Workflow['edges'] = [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'f1' },
      { from: 'f1', to: 'f2', branch: 'body' },
      { from: 'f2', to: 'm', branch: 'body' },
    ]
    const fx = effects()
    await runWorkflow({ id: 'w', nodes, edges }, fx)
    expect(fx.log).toEqual(['msg:success:1', 'msg:success:2', 'msg:success:1', 'msg:success:2'])

    const boom = effects({ callApi: async () => Promise.reject(new Error('Hỏng')) })
    const failing: Workflow = {
      id: 'w',
      nodes: [
        { id: 'f', type: 'forEach', config: { list: 'values.rows' } },
        { id: 'x', type: 'callApi', config: { entity: 'P', op: 'create' } },
        { id: 'm', type: 'showMessage', config: { text: 'không tới' } },
      ],
      edges: [{ from: 'f', to: 'x', branch: 'body' }, { from: 'f', to: 'm', branch: 'done' }],
    }
    const run = await runWorkflow(failing, { ...boom, values: { rows: [1, 2, 3] } })
    expect(run.ok).toBe(false)
    expect(run.steps.at(-1)).toEqual({ nodeId: 'x', error: 'Hỏng' })
    expect(boom.log).toEqual([])
  })
})

describe('kết quả của list', () => {
  it('result là mảng bản ghi dù API trả { data, meta }', async () => {
    const fx = effects({ callApi: async () => ({ data: [{ id: 'a' }, { id: 'b' }], meta: { total: 2 } }) })
    const nodes: Workflow['nodes'] = [
      { id: 'a', type: 'callApi', config: { entity: 'P', op: 'list' } },
      { id: 'b', type: 'showMessage', config: { text: '{{result.0.id}}-{{result.length}}' } },
    ]
    await runWorkflow({ id: 'w', nodes, edges: [{ from: 'a', to: 'b' }] }, fx)
    expect(fx.log).toEqual(['msg:success:a-2'])
  })
})

describe('ép kiểu payload theo kiểu field', () => {
  it('fieldTypes của entity ép number/boolean cho giá trị hằng và từ ô nhập', async () => {
    const sent: unknown[] = []
    const fx = effects({
      values: { qty: '3' },
      callApi: async (call) => (sent.push(call.values), {}),
      fieldTypes: (entity) => (entity === 'Product' ? { quantity: 'number', inStock: 'boolean', name: 'string' } : undefined),
    })
    const node: Workflow['nodes'][number] = {
      id: 'a',
      type: 'callApi',
      config: { entity: 'Product', op: 'create', payload: ['quantity={{values.qty}}', 'inStock=true', 'name=007', 'price=9'] },
    }
    await runWorkflow({ id: 'w', nodes: [node], edges: [] }, fx)
    expect(sent).toEqual([{ quantity: 3, inStock: true, name: '007', price: '9' }])
  })
})
