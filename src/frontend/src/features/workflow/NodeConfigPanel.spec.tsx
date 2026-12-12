// @vitest-environment jsdom
import { useSchemaStore, initialProject } from '../../core/schema-store'
import { blur, mount, setValue, unmountAll } from '../../shared/testing/dom'
import type { WorkflowNode } from '@codeflow/schema'
import { afterEach, describe, expect, it } from 'vitest'
import { NodeConfigPanel } from './NodeConfigPanel'

async function open(type: WorkflowNode['type'], config: WorkflowNode['config'] = {}) {
  const node: WorkflowNode = { id: 'n1', type, config }
  useSchemaStore.getState().load({
    ...initialProject(),
    workflows: [{ id: 'wf1', nodes: [node], edges: [] }],
  })
  return mount(<Panel />)
}

function Panel() {
  const node = useSchemaStore((s) => s.project.workflows[0].nodes[0])
  return <NodeConfigPanel workflowId="wf1" node={node} />
}

const config = () => useSchemaStore.getState().project.workflows[0].nodes[0].config
const control = <T extends HTMLElement>(root: HTMLElement, name: string) => root.querySelector<T>(`#prop-${name}`)!

describe('NodeConfigPanel', () => {
  afterEach(unmountAll)

  it('Delay giữ số nguyên ở hai biên, từ chối chữ, số lẻ và số ngoài khoảng', async () => {
    const root = await open('delay', { ms: 0 })
    const input = control<HTMLInputElement>(root, 'ms')
    expect(input.value).toBe('0')
    for (const value of ['êf', '-1', '5.5', '10001']) {
      await setValue(input, value)
      expect(input.getAttribute('aria-invalid')).toBe('true')
      expect(config().ms).toBe(0)
    }
    await blur(input)
    expect(input.value).toBe('0')
    await setValue(input, '10000')
    expect(config().ms).toBe(10000)
    expect(input.getAttribute('aria-invalid')).toBe('false')
  })

  it('tên biến và đường dẫn dữ liệu báo lỗi khi chứa tên dành riêng hoặc ký tự sai', async () => {
    const root = await open('setVariable', { name: 'total' })
    const name = control<HTMLInputElement>(root, 'name')
    for (const invalid of ['9total', 'constructor', 'a'.repeat(51)]) {
      await setValue(name, invalid)
      expect(name.getAttribute('aria-invalid')).toBe('true')
      expect(config().name).toBe('total')
    }
    const valid = 'a'.repeat(50)
    await setValue(name, valid)
    expect(config().name).toBe(valid)

    await unmountAll()
    const condition = await open('condition', { field: 'total' })
    const field = control<HTMLInputElement>(condition, 'field')
    await setValue(field, 'product.constructor')
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(config().field).toBe('total')
    await setValue(field, 'product.price')
    expect(config().field).toBe('product.price')
  })

  it('dữ liệu gửi đi nhận từng dòng tên=giá trị và giới hạn dòng', async () => {
    const root = await open('callApi', { op: 'create' })
    const payload = control<HTMLTextAreaElement>(root, 'payload')
    const boundary = 'a=' + 'đ'.repeat(253)
    await setValue(payload, boundary)
    expect(config().payload).toEqual([boundary])
    for (const value of ['name', `${boundary}đ`, Array.from({ length: 101 }, (_, i) => `a${i}=1`).join('\n')]) {
      await setValue(payload, value)
      expect(payload.getAttribute('aria-invalid')).toBe('true')
      expect(config().payload).toEqual([boundary])
    }
  })
})
