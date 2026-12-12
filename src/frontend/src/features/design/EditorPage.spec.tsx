// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { schoolAdminSample, shopSample } from '@codeflow/schema'
import { initialProject, useSchemaStore } from '../../core/schema-store'
import { EditorPage } from './EditorPage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// React Flow cần các API đo kích thước mà jsdom không có
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= ResizeObserverStub

const mounted: Root[] = []

async function renderEditor(): Promise<HTMLElement> {
  const container = document.createElement('div')
  const root = createRoot(container)
  mounted.push(root)
  await act(async () => root.render(<EditorPage />))
  return container
}

function setValue(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement
  Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
}

const node = (id: string) => useSchemaStore.getState().project.pages[0].components.find((c) => c.id === id)

describe('EditorPage (render trong jsdom, chưa kiểm thử kéo thả bằng trình duyệt)', () => {
  beforeEach(() => {
    useSchemaStore.getState().load(initialProject())
  })

  afterEach(async () => {
    await act(async () => mounted.splice(0).forEach((root) => root.unmount()))
    document.body.replaceChildren()
  })

  it('palette liệt kê component từ registry, nhóm theo category', async () => {
    const root = await renderEditor()
    const items = [...root.querySelectorAll('.palette-item')].map((el) => el.textContent)
    expect(items.sort()).toEqual(['Button', 'Card', 'Chart', 'Checkbox', 'Container', 'Form', 'Grid', 'Heading', 'Input', 'Select', 'Stat', 'Table', 'Text'])
    expect([...root.querySelectorAll('.palette-group')].map((el) => el.textContent)).toEqual(['Layout', 'Basic', 'Data'])
  })

  it('rê chuột vào component ở palette hiện ngay chỉ dẫn, rời chuột thì ẩn; mọi component đều có chỉ dẫn', async () => {
    const root = await renderEditor()
    const items = [...root.querySelectorAll<HTMLElement>('.palette-item')]
    expect(items.every((el) => (el.getAttribute('aria-description') ?? '').length > 20)).toBe(true)
    const card = items.find((el) => el.textContent === 'Card')!
    await act(async () => card.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })))
    expect(root.querySelector('.palette-tip')?.textContent).toContain('bo góc')
    await act(async () => card.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })))
    expect(root.querySelector('.palette-tip')).toBeNull()
  })

  it('tìm kiếm lọc palette', async () => {
    const root = await renderEditor()
    await act(async () => setValue(root.querySelector<HTMLInputElement>('.palette-search')!, 'tab'))
    expect([...root.querySelectorAll('.palette-item')].map((el) => el.textContent)).toEqual(['Table'])
  })

  it('canvas vẽ component lồng trong Container và chọn thì highlight', async () => {
    const { add } = useSchemaStore.getState()
    act(() => {
      add('p1', null, 'Container')
      add('p1', 'c1', 'Button')
    })
    const root = await renderEditor()
    expect(root.querySelector('.pv-container .pv-button')?.textContent).toBe('Button')
    expect(root.querySelector('.node.selected')).not.toBeNull()

    await act(async () => root.querySelector<HTMLElement>('.canvas')!.click())
    expect(root.querySelector('.node.selected')).toBeNull()
  })

  it('Properties: sửa prop ghi vào store và canvas cập nhật ngay', async () => {
    act(() => useSchemaStore.getState().add('p1', null, 'Button'))
    const root = await renderEditor()
    const input = root.querySelector<HTMLInputElement>('#prop-text')!
    expect(input.placeholder).toBe('Button')
    await act(async () => setValue(input, 'Lưu'))
    expect(node('c1')?.props.text).toBe('Lưu')
    expect(root.querySelector('.pv-button')?.textContent).toBe('Lưu')

    await act(async () => setValue(root.querySelector<HTMLSelectElement>('#prop-variant')!, 'secondary'))
    expect(node('c1')?.props.variant).toBe('secondary')
    await act(async () => root.querySelector<HTMLInputElement>('#prop-disabled')!.click())
    expect(node('c1')?.props.disabled).toBe(true)
  })

  it('Properties: Khôi phục mặc định bỏ prop khỏi schema', async () => {
    act(() => {
      useSchemaStore.getState().add('p1', null, 'Button')
      useSchemaStore.getState().setProps('c1', { text: 'Lưu' })
    })
    const root = await renderEditor()
    await act(async () => root.querySelector<HTMLButtonElement>('.prop-reset')!.click())
    expect(node('c1')?.props).not.toHaveProperty('text')
    expect(root.querySelector('.pv-button')?.textContent).toBe('Button')
    expect(root.querySelector('.prop-reset')).toBeNull()
  })

  it('Thuộc tính chữ, lựa chọn và bật tắt giữ đúng kiểu', async () => {
    act(() => useSchemaStore.getState().add('p1', null, 'Button'))
    const root = await renderEditor()
    const text = root.querySelector<HTMLInputElement>('#prop-text')!
    const variant = root.querySelector<HTMLSelectElement>('#prop-variant')!
    const disabled = root.querySelector<HTMLInputElement>('#prop-disabled')!
    expect(variant.tagName).toBe('SELECT')
    expect(disabled.type).toBe('checkbox')

    await act(async () => setValue(text, 'ệ'.repeat(255)))
    expect(node('c1')?.props.text).toHaveLength(255)
    await act(async () => setValue(text, 'ệ'.repeat(256)))
    expect(text.getAttribute('aria-invalid')).toBe('true')
    expect(node('c1')?.props.text).toHaveLength(255)

    await act(async () => setValue(variant, 'secondary'))
    expect(node('c1')?.props.variant).toBe('secondary')
    await act(async () => disabled.click())
    expect(node('c1')?.props.disabled).toBe(true)
    await act(async () => disabled.click())
    expect(node('c1')?.props.disabled).toBe(false)
  })

  it.each([
    ['Table', 'pageSize', 1, 100, '101'],
    ['Grid', 'columns', 1, 4, '0'],
    ['Container', 'gap', 0, 1000, '1000.1'],
  ] as const)('%s kiểm tra khoảng của %s', async (type, name, min, max, invalid) => {
    act(() => useSchemaStore.getState().add('p1', null, type))
    const root = await renderEditor()
    const input = root.querySelector<HTMLInputElement>(`#prop-${name}`)!
    await act(async () => setValue(input, String(min)))
    expect(node('c1')?.props[name]).toBe(min)
    await act(async () => setValue(input, invalid))
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(node('c1')?.props[name]).toBe(min)
    await act(async () => setValue(input, String(max)))
    expect(node('c1')?.props[name]).toBe(max)
  })

  it('danh sách lựa chọn của Select báo mục trùng và giữ danh sách hợp lệ', async () => {
    act(() => useSchemaStore.getState().add('p1', null, 'Select'))
    const root = await renderEditor()
    const input = root.querySelector<HTMLTextAreaElement>('#prop-options')!
    await act(async () => setValue(input, 'A\nB'))
    expect(node('c1')?.props.options).toEqual(['A', 'B'])
    await act(async () => setValue(input, 'A\nA'))
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(node('c1')?.props.options).toEqual(['A', 'B'])
  })

  it('Properties: Table báo bắt buộc, chọn entity thì liệt kê field để chọn cột', async () => {
    act(() => {
      useSchemaStore.getState().load({ ...structuredClone(schoolAdminSample), pages: [{ id: 'p1', route: '/', title: 'T', requireRole: [], components: [] }] })
      useSchemaStore.getState().add('p1', null, 'Table')
    })
    const root = await renderEditor()
    expect([...root.querySelectorAll('.prop-error')].map((e) => e.textContent)).toEqual(['bắt buộc', 'bắt buộc'])
    expect(root.querySelector('.node-warn')?.textContent).toContain('entity')

    await act(async () => setValue(root.querySelector<HTMLSelectElement>('#prop-entity')!, 'Student'))
    expect(node('c1')?.props.entity).toBe('Student')
    const boxes = [...root.querySelectorAll<HTMLInputElement>('.prop-checks input')]
    expect(boxes.map((b) => b.parentElement?.textContent)).toContain('email')

    const emailBox = boxes.find((b) => b.parentElement?.textContent === 'email')!
    await act(async () => emailBox.click())
    expect(node('c1')?.props.columns).toEqual(['email'])
    expect(root.querySelector('.node-warn')).toBeNull()
    expect(root.querySelector('.pv-table th')?.textContent).toBe('email')

    await act(async () => setValue(root.querySelector<HTMLSelectElement>('#prop-entity')!, ''))
    expect(node('c1')?.props).not.toHaveProperty('columns')
  })

  it('phím Delete xóa component đang chọn, nhưng không khi đang gõ trong input', async () => {
    act(() => {
      useSchemaStore.getState().add('p1', null, 'Button')
      useSchemaStore.getState().add('p1', null, 'Text')
    })
    const root = await renderEditor()
    document.body.append(root)
    const input = root.querySelector<HTMLInputElement>('#prop-content')!
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true })))
    expect(node('c2')).toBeDefined()

    await act(async () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })))
    expect(node('c2')).toBeUndefined()
    expect(node('c1')).toBeDefined()
  })

  it('Form vẽ các field của entity', async () => {
    act(() => {
      useSchemaStore.getState().load({ ...structuredClone(schoolAdminSample), pages: [{ id: 'p1', route: '/', title: 'T', requireRole: [], components: [] }] })
      useSchemaStore.getState().add('p1', null, 'Form')
      useSchemaStore.getState().setProps('c1', { entity: 'Student' })
    })
    const root = await renderEditor()
    expect([...root.querySelectorAll('.pv-form .pv-field span')].map((e) => e.textContent)).toEqual(['name', 'email', 'age'])
  })

  describe('quản lý trang', () => {
    const project = () => useSchemaStore.getState().project
    const button = (root: HTMLElement, label: string) => root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!

    it('thêm trang mới, chọn nó và canvas chuyển sang trang đó', async () => {
      const root = await renderEditor()
      await act(async () =>
        [...root.querySelectorAll('button')].find((b) => b.textContent === 'Thêm trang')!.click(),
      )
      expect(project().pages.map((p) => p.id)).toEqual(['p1', 'p2'])
      expect([...root.querySelectorAll('.page-item')].map((el) => el.classList.contains('page-current'))).toEqual([false, true])
      expect(root.querySelector<HTMLInputElement>('#page-route')!.value).toBe('/trang-2')
    })

    it('kiểm tra biên tên trang và đường dẫn ngay khi nhập', async () => {
      const root = await renderEditor()
      const title = () => root.querySelector<HTMLInputElement>('#page-title')!
      const route = () => root.querySelector<HTMLInputElement>('#page-route')!
      const enter = (el: HTMLElement) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await act(async () => setValue(title(), 'ệ'.repeat(101)))
      expect(title().getAttribute('aria-invalid')).toBe('true')
      await act(async () => enter(title()))
      expect(project().pages[0].title).toBe('Trang chủ')
      await act(async () => setValue(title(), 'ệ'.repeat(100)))
      await act(async () => enter(title()))
      expect(project().pages[0].title).toHaveLength(100)
      for (const invalid of ['/đường', '/a//b', '/LOGIN', '/a/..', '/' + 'a'.repeat(200)]) {
        await act(async () => setValue(route(), invalid))
        expect(route().getAttribute('aria-invalid')).toBe('true')
        await act(async () => enter(route()))
        expect(project().pages[0].route).toBe('/')
      }
      const valid = '/' + 'a'.repeat(199)
      await act(async () => setValue(route(), valid))
      await act(async () => enter(route()))
      expect(project().pages[0].route).toBe(valid)
    })

    it('đổi route: route sai bị từ chối và hiện lỗi, route đúng được ghi vào schema', async () => {
      const root = await renderEditor()
      const route = root.querySelector<HTMLInputElement>('#page-route')!
      await act(async () => setValue(route, 'khong-co-slash'))
      await act(async () => route.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
      expect(root.querySelector('[role="alert"]')?.textContent).toContain('bắt đầu')
      expect(project().pages[0].route).toBe('/')

      await act(async () => setValue(root.querySelector<HTMLInputElement>('#page-route')!, '/home'))
      await act(async () =>
        root.querySelector('#page-route')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
      )
      expect(project().pages[0].route).toBe('/home')
      expect(root.querySelector('[role="alert"]')).toBeNull()
    })

    it('chọn role được xem lấy từ roles của schema', async () => {
      act(() => useSchemaStore.getState().load(structuredClone(schoolAdminSample)))
      const root = await renderEditor()
      const boxes = [...root.querySelectorAll<HTMLInputElement>('.page-settings .prop-checks input')]
      expect(boxes.map((b) => b.parentElement?.textContent)).toEqual(['admin', 'user'])
      await act(async () => boxes[0].click())
      expect(project().pages[0].requireRole).toEqual(['user'])
    })

    it('trang cuối cùng không xóa được; có nhiều trang thì xóa và đổi thứ tự được', async () => {
      const root = await renderEditor()
      await act(async () => button(root, 'Xóa Trang chủ').click())
      expect(project().pages).toHaveLength(1)
      expect(root.querySelector('[role="alert"]')?.textContent).toContain('ít nhất một trang')

      await act(async () => [...root.querySelectorAll('button')].find((b) => b.textContent === 'Thêm trang')!.click())
      await act(async () => button(root, 'Đưa Trang mới lên').click())
      expect(project().pages.map((p) => p.id)).toEqual(['p2', 'p1'])
      await act(async () => button(root, 'Xóa Trang mới').click())
      expect(project().pages.map((p) => p.id)).toEqual(['p1'])
    })

    it('Tạo trang từ entity thả sẵn Heading + Table + Button', async () => {
      act(() => useSchemaStore.getState().load(structuredClone(schoolAdminSample)))
      const root = await renderEditor()
      await act(async () => [...root.querySelectorAll('button')].find((b) => b.textContent === 'Tạo trang')!.click())
      const created = project().pages.at(-1)!
      expect(created.title).toBe('Danh sách Student')
      expect(created.components.map((c) => c.type)).toEqual(['Heading', 'Table', 'Button'])
      expect(root.querySelector('.pv-table th')?.textContent).toBe('name')
    })
  })

  describe('chế độ xem trước', () => {
    it('chuyển Thiết kế <-> Xem trước và vẽ UI thật từ schema', async () => {
      act(() => useSchemaStore.getState().load(structuredClone(schoolAdminSample)))
      const root = await renderEditor()
      const tab = (label: string) => [...root.querySelectorAll('button')].find((b) => b.textContent === label)!
      expect(root.querySelector('.rp-app')).toBeNull()

      await act(async () => tab('Xem trước').click())
      expect(root.querySelector('.palette-item')).toBeNull()
      expect(root.querySelectorAll('.rp-app tbody tr').length).toBe(10)
      expect([...root.querySelectorAll('.rp-nav')].map((b) => b.textContent)).toEqual(['Sinh viên'])

      await act(async () => tab('Thiết kế').click())
      expect(root.querySelector('.rp-app')).toBeNull()
      expect(root.querySelector('.palette-item')).not.toBeNull()
    })
  })

  describe('Grid và quan hệ', () => {
    it('Grid nhận nhiều component, mỗi con một ô, columns lấy từ props', async () => {
      const root = await renderEditor()
      act(() => {
        const { add, setProps } = useSchemaStore.getState()
        add('p1', null, 'Grid')
        add('p1', 'c1', 'Text')
        add('p1', 'c1', 'Button')
        setProps('c1', { columns: 3 })
      })
      expect(root.querySelectorAll('.pv-grid > .pv-grid-cell')).toHaveLength(2)
      expect(root.querySelector<HTMLElement>('.pv-grid')!.style.gridTemplateColumns).toBe('repeat(3, minmax(0, 1fr))')
      expect(useSchemaStore.getState().project.pages[0].components[0].children!.map((c) => c.type)).toEqual(['Text', 'Button'])
    })

    it('Form và Table trong canvas hiện ô chọn / nhãn mẫu cho field ref', async () => {
      act(() => {
        useSchemaStore.getState().load({ ...structuredClone(shopSample), pages: initialProject().pages })
        const { add, setProps } = useSchemaStore.getState()
        add('p1', null, 'Form')
        setProps('c1', { entity: 'Order' })
        add('p1', null, 'Table')
        setProps('c2', { entity: 'Order', columns: ['customer'] })
      })
      const root = await renderEditor()
      expect(root.querySelector('.pv-form select option')?.textContent).toBe('Customer 1')
      expect(root.querySelector('.pv-table tbody td')?.textContent).toBe('Customer 1')
    })
  })

  describe('workflow', () => {
    const project = () => useSchemaStore.getState().project
    const tab = (root: HTMLElement, label: string) => [...root.querySelectorAll('button')].find((b) => b.textContent === label)!

    it('Button có select "Workflow cho onClick"; tạo mới gắn id vào events và mở chế độ Workflow', async () => {
      const root = await renderEditor()
      act(() => {
        useSchemaStore.getState().add('p1', null, 'Button')
      })
      const label = [...root.querySelectorAll('.panel label')].find((l) => l.textContent === 'Workflow cho onClick')
      expect(label).toBeDefined()
      await act(async () => tab(root, 'Tạo workflow mới').click())
      expect(project().workflows.map((w) => w.id)).toEqual(['wf1'])
      expect(project().pages[0].components[0].events).toEqual({ onClick: 'wf1' })
      expect(root.querySelector('.wf-editor')).not.toBeNull()
      expect(root.querySelector('.palette-item')).toBeNull()
    })

    it('chọn workflow có sẵn trong select ghi events, bỏ chọn thì xóa events', async () => {
      act(() => {
        useSchemaStore.getState().load({ ...initialProject(), workflows: [{ id: 'wf1', nodes: [], edges: [] }] })
        useSchemaStore.getState().add('p1', null, 'Button')
      })
      const root = await renderEditor()
      const select = root.querySelector<HTMLSelectElement>('#event-onClick')!
      await act(async () => setValue(select, 'wf1'))
      expect(project().pages[0].components[0].events).toEqual({ onClick: 'wf1' })
      await act(async () => setValue(root.querySelector<HTMLSelectElement>('#event-onClick')!, ''))
      expect(project().pages[0].components[0].events).toBeUndefined()
    })

    it('component không có event (Text) không hiện phần workflow', async () => {
      const root = await renderEditor()
      act(() => {
        useSchemaStore.getState().add('p1', null, 'Text')
      })
      expect(root.querySelector('#event-onClick')).toBeNull()
    })

    it('workflow dùng làm hook phía server: có nhãn, ghi chú, và khóa node chỉ chạy ở trình duyệt', async () => {
      const base = initialProject()
      act(() => {
        useSchemaStore.getState().load({
          ...base,
          entities: [{ name: 'Product', ownerOnly: false, hooks: { afterCreate: 'wf1' }, fields: [{ name: 'name', type: 'string' }] }],
          workflows: [{ id: 'wf1', nodes: [], edges: [] }],
        })
      })
      const root = await renderEditor()
      await act(async () => tab(root, 'Workflow').click())
      expect(root.querySelector('.wf-badge')?.textContent).toContain('server')
      expect(root.querySelector('.wf-server-note')?.textContent).toContain('Product.afterCreate')
      const palette = [...root.querySelectorAll<HTMLButtonElement>('.wf-palette button')]
      const enabled = palette.filter((b) => !b.disabled).map((b) => b.textContent?.trim())
      expect(enabled).toEqual(['+ Call API', '+ Condition', '+ Set variable', '+ For each'])
      expect(palette.filter((b) => b.disabled)).toHaveLength(4)
    })

    it('chế độ Workflow: tạo workflow, thêm node từ palette, sửa config và hiện lỗi kiểm tra', async () => {
      const root = await renderEditor()
      await act(async () => tab(root, 'Workflow').click())
      await act(async () => tab(root, 'Tạo workflow').click())
      expect(project().workflows).toHaveLength(1)
      await act(async () => tab(root, '+ Navigate').click())
      await act(async () => tab(root, '+ Show message').click())
      expect(project().workflows[0].nodes.map((n) => n.type)).toEqual(['navigate', 'showMessage'])
      expect(root.querySelector('.wf-issues')?.textContent).toContain('2 node bắt đầu')
      expect(root.querySelector('.wf-issues')?.textContent).toContain('text')

      const text = root.querySelector<HTMLInputElement>('#prop-text')!
      await act(async () => setValue(text, 'Xin chào'))
      expect(project().workflows[0].nodes[1].config).toMatchObject({ kind: 'success', text: 'Xin chào' })
      await act(async () => [...root.querySelectorAll('button')].find((b) => b.textContent === 'Xóa node')!.click())
      expect(project().workflows[0].nodes.map((n) => n.type)).toEqual(['navigate'])
    })
  })
})
