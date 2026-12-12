// @vitest-environment jsdom
import { useSchemaStore, initialProject } from '../../core/schema-store'
import { blur, mount, setValue, unmountAll } from '../../shared/testing/dom'
import { inventorySample, type WorkflowNode } from '@codeflow/schema'
import { act } from 'react'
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

  describe('gợi ý tên values', () => {
    async function openInInventory(id: string, nodeIndex: number) {
      useSchemaStore.getState().load(structuredClone(inventorySample))
      const project = useSchemaStore.getState().project
      const workflow = project.workflows.find((w) => w.id === id)!
      const node = workflow.nodes[nodeIndex]
      return mount(<NodeConfigPanel workflowId={id} node={node} />)
    }
    const chips = (root: HTMLElement) => [...root.querySelectorAll('.wf-suggest-chip')].map((el) => el.textContent)
    const nodeConfig = (id: string, i: number) => useSchemaStore.getState().project.workflows.find((w) => w.id === id)!.nodes[i].config

    it('payload: hiện các bindField của trang dùng workflow, bấm thì thêm một dòng tên={{values.tên}}', async () => {
      const root = await openInInventory('quick-add', 0)
      expect(chips(root).sort()).toEqual(['category', 'categoryRef', 'inStock', 'name', 'price', 'sku'])
      const before = (nodeConfig('quick-add', 0).payload as string[]).length
      await act(async () => root.querySelector<HTMLButtonElement>('.wf-suggest-chip')!.click())
      const payload = nodeConfig('quick-add', 0).payload as string[]
      expect(payload).toHaveLength(before + 1)
      expect(payload.at(-1)).toMatch(/^(\w+)=\{\{values\.\1\}\}$/)
    })

    it('workflow gắn vào dòng của bảng hoặc hook: gợi ý field của entity', async () => {
      const root = await openInInventory('show-product', 0)
      expect(chips(root)).toEqual(expect.arrayContaining(['id', 'name', 'sku', 'quantity']))
    })

    it('thông báo: bấm thì nối {{values.tên}} vào cuối nội dung; vẫn gõ tay được', async () => {
      const root = await openInInventory('quick-add', 1)
      const before = String(nodeConfig('quick-add', 1).text)
      await act(async () => [...root.querySelectorAll<HTMLButtonElement>('.wf-suggest-chip')].find((el) => el.textContent === 'sku')!.click())
      expect(nodeConfig('quick-add', 1).text).toBe(`${before} {{values.sku}}`)
    })

    it('Condition: chỉ gợi ý cho field khi nguồn là values', async () => {
      const root = await openInInventory('quick-add', 2)
      expect(chips(root).length).toBeGreaterThan(0)
      await act(async () => [...root.querySelectorAll<HTMLButtonElement>('.wf-suggest-chip')].find((el) => el.textContent === 'price')!.click())
      expect(nodeConfig('quick-add', 2).field).toBe('price')
    })

    it('workflow chưa gắn ở đâu thì báo chưa có tên để chọn', async () => {
      const root = await open('showMessage', { text: '' })
      expect(chips(root)).toEqual([])
      expect(root.textContent).toContain('Chưa có tên values nào để chọn')
    })
  })
})
