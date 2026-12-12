// [CodeFlow · frontend Studio]
// Chạy workflow ngay trong Studio (Xem trước): duyệt node, rẽ nhánh, gọi API giả; dùng cùng
// runtime với app sinh ra nên kết quả giống nhau.

import {
  assignVariable,
  buildPayload,
  delayMs,
  interpolate,
  listOf,
  matches,
  MAX_STEPS,
  recordId,
  type Workflow,
  type WorkflowEdge,
  type WorkflowNode,
  type WorkflowScope,
} from '@codeflow/schema'

export type MessageKind = 'success' | 'error' | 'info'

export interface ApiCall {
  entity: string
  op: string
  /** Id bản ghi cho get/update/delete */
  id?: string
  values: Record<string, unknown>
}

/** Phần "bên ngoài" của workflow; preview cấp bản giả lập, app sinh ra cấp bản thật. */
export interface WorkflowEffects {
  values: Record<string, unknown>
  /** Tham số của sự kiện, ví dụ `id` của dòng vừa bấm trong Table */
  params?: Record<string, unknown>
  callApi: (call: ApiCall) => Promise<unknown>
  navigate: (to: string) => void
  message: (kind: MessageKind, text: string) => void
  /** Kiểu field (tên payload -> kiểu) của entity, để ép kiểu giá trị trong payload của Call API */
  fieldTypes?: (entity: string) => Record<string, string> | undefined
  /** Hỏi Có/Không cho node Confirm; không cấp thì coi như người dùng chọn Có */
  confirm?: (text: string) => Promise<boolean>
  /** Chờ cho node Delay; mặc định dùng setTimeout (test truyền bản không chờ) */
  sleep?: (ms: number) => Promise<void>
}

export interface StepLog {
  nodeId: string
  /** Với node có nhánh: nhánh được chọn (condition/confirm) */
  branch?: NonNullable<WorkflowEdge['branch']>
  /** Với For each: số phần tử đã lặp */
  iterations?: number
  /** Vị trí vòng lặp khi node chạy trong nhánh body của For each */
  index?: number
  error?: string
}

export interface WorkflowRun {
  ok: boolean
  steps: StepLog[]
  error?: string
}

function isListResult(value: unknown): value is { data: unknown[] } {
  return value !== null && typeof value === 'object' && Array.isArray((value as { data?: unknown }).data)
}

function startOf(workflow: Workflow): WorkflowNode | undefined {
  const targets = new Set(workflow.edges.map((e) => e.to))
  return workflow.nodes.find((n) => !targets.has(n.id))
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * Chạy workflow từ node bắt đầu: mỗi node xong thì đi theo cạnh ra (node có nhánh chọn cạnh theo kết quả).
 * For each chạy nhánh `body` cho từng phần tử rồi đi tiếp theo nhánh `done`.
 * Lỗi của node dừng workflow và được báo trong kết quả; không bao giờ ném ngoại lệ ra ngoài.
 */
export async function runWorkflow(workflow: Workflow, effects: WorkflowEffects): Promise<WorkflowRun> {
  const steps: StepLog[] = []
  const nodes = new Map(workflow.nodes.map((n) => [n.id, n]))
  const scope: WorkflowScope = { values: effects.values, params: effects.params, vars: {}, result: undefined }
  const sleep = effects.sleep ?? defaultSleep
  let executed = 0
  let currentId = ''

  const next = (id: string, branch?: StepLog['branch']): WorkflowNode | undefined => {
    const edge = workflow.edges.find((e) => e.from === id && (branch === undefined || e.branch === branch))
    return edge && nodes.get(edge.to)
  }

  async function runFrom(start: WorkflowNode | undefined, index?: number): Promise<void> {
    let current = start
    while (current) {
      if (++executed > MAX_STEPS) throw new Error('Workflow chạy quá nhiều bước (có vòng lặp?)')
      const { id, type, config } = current
      currentId = id
      const log: StepLog = { nodeId: id }
      if (index !== undefined) log.index = index
      let following: WorkflowNode | undefined

      if (type === 'callApi') {
        const op = String(config.op ?? 'create')
        const targetId = recordId(config.idSource, scope)
        // giống `requireId` của code sinh ra: get/update/delete bắt buộc có id
        if (targetId === undefined && (op === 'get' || op === 'update' || op === 'delete')) throw new Error('Thiếu id bản ghi cho workflow')
        const response = await effects.callApi({
          entity: String(config.entity ?? ''),
          op,
          id: targetId,
          values:
            op === 'create' || op === 'update'
              ? buildPayload(config.payload, scope, effects.fieldTypes?.(String(config.entity ?? '')))
              : effects.values,
        })
        // `list` trả { data, meta }; result là mảng bản ghi, giống code của app sinh ra
        scope.result = op === 'list' && isListResult(response) ? response.data : response
        if (typeof config.saveAs === 'string' && config.saveAs) scope.vars[config.saveAs] = scope.result
        following = next(id)
      } else if (type === 'condition') {
        log.branch = matches(config, scope) ? 'true' : 'false'
        following = next(id, log.branch)
      } else if (type === 'confirm') {
        const answer = effects.confirm ? await effects.confirm(interpolate(String(config.text ?? ''), scope)) : true
        log.branch = answer ? 'true' : 'false'
        following = next(id, log.branch)
      } else if (type === 'navigate') {
        effects.navigate(String(config.to ?? ''))
        following = next(id)
      } else if (type === 'showMessage') {
        const kind = config.kind === 'error' || config.kind === 'info' ? config.kind : 'success'
        effects.message(kind, interpolate(String(config.text ?? ''), scope))
        following = next(id)
      } else if (type === 'setVariable') {
        assignVariable(scope.vars, config, scope)
        following = next(id)
      } else if (type === 'delay') {
        await sleep(delayMs(config.ms))
        following = next(id)
      } else if (type === 'forEach') {
        const items = listOf(config.list, scope)
        const body = next(id, 'body')
        const saved = { item: scope.item, index: scope.index }
        steps.push({ ...log, iterations: items.length })
        for (let i = 0; i < items.length; i++) {
          scope.item = items[i]
          scope.index = i
          await runFrom(body, i)
        }
        scope.item = saved.item
        scope.index = saved.index
        currentId = id
        current = next(id, 'done')
        continue
      }

      steps.push(log)
      current = following
    }
  }

  try {
    await runFrom(startOf(workflow))
    return { ok: true, steps }
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e)
    steps.push({ nodeId: currentId, error })
    return { ok: false, steps, error }
  }
}
