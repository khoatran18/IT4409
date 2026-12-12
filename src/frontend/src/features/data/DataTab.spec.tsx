// @vitest-environment jsdom
import { createEmptyProject, schoolAdminSample, shopSample } from '@codeflow/schema'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useSchemaStore } from '../../core/schema-store'
import { click, flush, mount, setValue, unmountAll } from '../../shared/testing/dom'
import { DataTab } from './DataTab'

const project = () => useSchemaStore.getState().project
const entity = (name: string) => project().entities.find((e) => e.name === name)

describe('DataTab', () => {
  beforeEach(() => useSchemaStore.getState().load(structuredClone(schoolAdminSample)))
  afterEach(unmountAll)

  it('liệt kê entity và field của entity đang chọn', async () => {
    const root = await mount(<DataTab />)
    expect([...root.querySelectorAll('.data-entities li')].map((li) => li.textContent)).toEqual(['Student'])
    expect([...root.querySelectorAll<HTMLInputElement>('input[aria-label="Tên field"]')].map((i) => i.value)).toEqual(['name', 'email', 'age'])
  })

  it('thêm entity rồi thêm field, ghi vào store', async () => {
    const root = await mount(<DataTab />)
    await click([...root.querySelectorAll('button')].find((b) => b.textContent === 'Thêm entity')!)
    expect(project().entities.map((e) => e.name)).toEqual(['Student', 'Entity1'])
    await click([...root.querySelectorAll('button')].find((b) => b.textContent === 'Thêm field')!)
    expect(entity('Entity1')?.fields).toEqual([{ name: 'field1', type: 'string', required: false }])
  })

  it('đổi tên entity hợp lệ ghi vào store, tên trùng chỉ báo lỗi', async () => {
    const root = await mount(<DataTab />)
    await click([...root.querySelectorAll('button')].find((b) => b.textContent === 'Thêm entity')!)
    const name = root.querySelector<HTMLInputElement>('.data-editor .ui-input')!
    await setValue(name, 'student')
    expect(root.querySelector('.data-editor .data-error')?.textContent).toContain('bị trùng')
    expect(project().entities.map((e) => e.name)).toEqual(['Student', 'Entity1'])

    await setValue(name, '1abc')
    expect(root.querySelector('.data-editor .data-error')?.textContent).toContain('bắt đầu bằng chữ')

    await setValue(name, 'Book')
    expect(root.querySelector('.data-editor .data-error')).toBeNull()
    expect(project().entities.map((e) => e.name)).toEqual(['Student', 'Book'])
  })

  it('tên có dấu tiếng Việt tự đổi thành tên không dấu khi rời ô, ở cả entity và field', async () => {
    const root = await mount(<DataTab />)
    await click([...root.querySelectorAll('button')].find((b) => b.textContent === 'Thêm entity')!)
    const name = root.querySelector<HTMLInputElement>('.data-editor .ui-input')!
    await setValue(name, 'Sản phẩm')
    expect(project().entities.map((e) => e.name)).toEqual(['Student', 'Entity1'])
    name.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    await flush()
    expect(project().entities.map((e) => e.name)).toEqual(['Student', 'SanPham'])
    expect(root.querySelector('.data-editor .data-error')).toBeNull()

    await click([...root.querySelectorAll('button')].find((b) => b.textContent === 'Thêm field')!)
    const field = root.querySelector<HTMLInputElement>('input[aria-label="Tên field"]')!
    await setValue(field, 'giá bán')
    field.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    await flush()
    expect(entity('SanPham')?.fields.map((f) => f.name)).toEqual(['giaBan'])
  })

  it('field dùng tên dành riêng hiện lỗi ngay và trong danh sách tổng hợp', async () => {
    const root = await mount(<DataTab />)
    const first = root.querySelector<HTMLInputElement>('input[aria-label="Tên field"]')!
    await setValue(first, 'id')
    expect(root.querySelector('.data-fields .data-error')?.textContent).toContain('do hệ thống quản lý')
    expect(root.querySelector('.data-issues')?.textContent).toContain('entities[0].fields[0].name')
    await setValue(first, 'title')
    expect(root.querySelector('.data-fields .data-error')).toBeNull()
    expect(root.querySelector('.data-issues')).toBeNull()
  })

  it.each([
    ['string', 'ệ'.repeat(255), 'ệ'.repeat(256)],
    ['text', 'ệ'.repeat(65535), 'ệ'.repeat(65536)],
    ['date', '2000-02-29', '1900-02-29'],
    ['number', '-0.25', '1e999'],
  ] as const)('mặc định kiểu %s kiểm tra ngay và giữ giá trị hợp lệ', async (type, valid, invalid) => {
    const root = await mount(<DataTab />)
    if (type !== 'string') await setValue(root.querySelector<HTMLSelectElement>('select[aria-label="Kiểu của name"]')!, type)
    const field = root.querySelector<HTMLInputElement>('input[aria-label="Mặc định của name"]')!
    await setValue(field, valid)
    const expected = type === 'number' ? Number(valid) : valid
    expect(entity('Student')?.fields[0].default).toBe(expected)
    await setValue(field, invalid)
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(field.getAttribute('aria-describedby')!)?.getAttribute('role')).toBe('alert')
    expect(entity('Student')?.fields[0].default).toBe(expected)
  })

  it('ngày mặc định nhận hai biên năm, từ chối năm ngoài khoảng', async () => {
    const root = await mount(<DataTab />)
    await setValue(root.querySelector<HTMLSelectElement>('select[aria-label="Kiểu của name"]')!, 'date')
    const input = root.querySelector<HTMLInputElement>('input[aria-label="Mặc định của name"]')!
    for (const value of ['1000-01-01', '9999-12-31']) {
      await setValue(input, value)
      expect(entity('Student')?.fields[0].default).toBe(value)
    }
    for (const value of ['0999-12-31', '10000-01-01', '2024-04-31', '2024-1-01']) {
      await setValue(input, value)
      expect(input.getAttribute('aria-invalid')).toBe('true')
      expect(entity('Student')?.fields[0].default).toBe('9999-12-31')
    }
  })

  it('enum báo lựa chọn dài, rỗng, trùng, quá nhiều và mặc định không còn trong danh sách', async () => {
    const root = await mount(<DataTab />)
    await setValue(root.querySelector<HTMLSelectElement>('select[aria-label="Kiểu của name"]')!, 'enum')
    const input = root.querySelector<HTMLInputElement>('input[aria-label="Lựa chọn của name"]')!
    const options = ['đ'.repeat(255), ...Array.from({ length: 99 }, (_, i) => `Mục ${i}`)]
    await setValue(input, options.join(','))
    expect(input.getAttribute('aria-invalid')).toBe('false')
    for (const value of ['đ'.repeat(256), 'A, ,B', 'A,A', [...options, 'Mục cuối'].join(',')]) {
      await setValue(input, value)
      expect(input.getAttribute('aria-invalid')).toBe('true')
    }
    await setValue(input, 'A,B')
    const defaultInput = root.querySelector<HTMLSelectElement>('select[aria-label="Mặc định của name"]')!
    await setValue(defaultInput, 'B')
    expect(entity('Student')?.fields[0].default).toBe('B')
    await setValue(input, 'A')
    expect(defaultInput.getAttribute('aria-invalid')).toBe('true')
    await setValue(defaultInput, 'A')
    expect(defaultInput.getAttribute('aria-invalid')).toBe('false')
    await setValue(input, '')
    await setValue(defaultInput, '')
    expect(entity('Student')?.fields[0].default).toBeUndefined()
  })

  it('tên entity nhận 50 chữ không dấu và giữ tên cũ khi quá dài', async () => {
    const root = await mount(<DataTab />)
    const input = root.querySelector<HTMLInputElement>('.data-editor input.ui-input')!
    const limit = 'A'.repeat(50)
    await setValue(input, limit)
    expect(project().entities[0].name).toBe(limit)
    await setValue(input, `${limit}x`)
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(project().entities[0].name).toBe(limit)
  })

  it('đổi kiểu sang enum, nhập lựa chọn và mặc định', async () => {
    const root = await mount(<DataTab />)
    await setValue(root.querySelector<HTMLSelectElement>('select[aria-label="Kiểu của name"]')!, 'enum')
    expect(root.querySelector('.data-fields .data-error')?.textContent).toContain('ít nhất một lựa chọn')
    await setValue(root.querySelector<HTMLInputElement>('input[aria-label="Lựa chọn của name"]')!, 'A, B')
    expect(entity('Student')?.fields[0]).toMatchObject({ type: 'enum', options: ['A', 'B'] })
    await setValue(root.querySelector<HTMLSelectElement>('select[aria-label="Mặc định của name"]')!, 'B')
    expect(entity('Student')?.fields[0].default).toBe('B')
  })

  it('bắt buộc, duy nhất, ownerOnly và database', async () => {
    const root = await mount(<DataTab />)
    await click(root.querySelector<HTMLInputElement>('input[aria-label="Duy nhất: name"]')!)
    expect(entity('Student')?.fields[0].unique).toBe(true)
    await click(root.querySelector<HTMLInputElement>('input[aria-label="Bắt buộc: age"]')!)
    expect(entity('Student')?.fields[2].required).toBe(true)
    await click(root.querySelector<HTMLInputElement>('.data-check input')!)
    expect(entity('Student')?.ownerOnly).toBe(true)
    await setValue(root.querySelector<HTMLSelectElement>('.data-settings select')!, 'mysql')
    expect(project().meta.database).toBe('mysql')
  })

  it('xóa field và xóa entity (có xác nhận)', async () => {
    const root = await mount(<DataTab />)
    await click(root.querySelector<HTMLButtonElement>('button[aria-label="Xóa field age"]')!)
    expect(entity('Student')?.fields.map((f) => f.name)).toEqual(['name', 'email'])
    window.confirm = () => false
    const remove = [...root.querySelectorAll('button')].find((b) => b.textContent === 'Xóa entity')!
    await click(remove)
    expect(entity('Student')).toBeDefined()
    window.confirm = () => true
    await click(remove)
    expect(project().entities).toEqual([])
    expect(root.textContent).toContain('Chưa có entity nào')
  })

  it('field ref: chọn entity đích, chọn displayField, không cho xóa entity đang bị tham chiếu', async () => {
    useSchemaStore.getState().load(structuredClone(shopSample))
    const root = await mount(<DataTab />)
    await click(root.querySelectorAll<HTMLButtonElement>('.data-entities li button')[1])
    const target = root.querySelector<HTMLSelectElement>('select[aria-label="Entity đích của customer"]')!
    expect(target.value).toBe('Customer')
    expect(root.querySelector('input[aria-label="Duy nhất: customer"]')).toHaveProperty('disabled', true)

    await setValue(target, '')
    expect(root.querySelector('.data-fields .data-error')?.textContent).toContain('Chọn entity đích')
    await setValue(target, 'Customer')
    expect(root.querySelector('.data-issues')).toBeNull()

    await click(root.querySelectorAll<HTMLButtonElement>('.data-entities li button')[0])
    const display = root.querySelector<HTMLSelectElement>('select[aria-label="displayField"]')!
    expect([...display.options].map((o) => o.value)).toEqual(['', 'name', 'email'])
    await setValue(display, 'email')
    expect(entity('Customer')?.displayField).toBe('email')

    const remove = [...root.querySelectorAll('button')].find((b) => b.textContent === 'Xóa entity')!
    expect(remove.disabled).toBe(true)
    expect(root.querySelector('.data-editor > .data-error')?.textContent).toContain('Order.customer')
  })

  it('đổi kiểu field sang ref hiện ô chọn entity đích', async () => {
    useSchemaStore.getState().load(structuredClone(shopSample))
    const root = await mount(<DataTab />)
    await setValue(root.querySelector<HTMLSelectElement>('select[aria-label="Kiểu của name"]')!, 'ref')
    expect(root.querySelector<HTMLSelectElement>('select[aria-label="Entity đích của name"]')).not.toBeNull()
  })

  it('project rỗng không lỗi', async () => {
    useSchemaStore.getState().load(createEmptyProject('t'))
    const root = await mount(<DataTab />)
    expect(root.textContent).toContain('Chưa có entity nào')
    expect(root.querySelector('.data-issues')).toBeNull()
  })
})

describe('DataTab: hook phía server', () => {
  beforeEach(() => useSchemaStore.getState().load({ ...structuredClone(schoolAdminSample), workflows: [{ id: 'wf1', nodes: [], edges: [] }] }))
  afterEach(unmountAll)

  it('chọn workflow cho sự kiện ghi hooks vào entity, bỏ chọn thì xóa', async () => {
    const root = await mount(<DataTab />)
    expect([...root.querySelectorAll('.data-hook label')].map((l) => l.textContent)).toEqual([
      'Sau khi tạo bản ghi (afterCreate)',
      'Sau khi sửa bản ghi (afterUpdate)',
      'Sau khi xóa bản ghi (afterDelete)',
    ])
    await setValue(root.querySelector<HTMLSelectElement>('#hook-afterCreate')!, 'wf1')
    expect(entity('Student')?.hooks).toEqual({ afterCreate: 'wf1' })
    await setValue(root.querySelector<HTMLSelectElement>('#hook-afterCreate')!, '')
    expect(entity('Student')?.hooks).toBeUndefined()
  })

  it('"Tạo workflow mới" tạo workflow rỗng và gắn vào sự kiện', async () => {
    const root = await mount(<DataTab />)
    const button = root.querySelectorAll<HTMLButtonElement>('.data-hook button')[2]
    await click(button)
    expect(project().workflows.map((w) => w.id)).toEqual(['wf1', 'wf2'])
    expect(entity('Student')?.hooks).toEqual({ afterDelete: 'wf2' })
  })

  it('workflow đang gắn vào sự kiện giao diện bị khóa trong danh sách hook', async () => {
    useSchemaStore.getState().load({
      ...structuredClone(schoolAdminSample),
      workflows: [{ id: 'wf1', nodes: [], edges: [] }],
    })
    // schoolAdminSample đã gắn wf1 vào một Button: chọn wf1 làm hook phải bị vô hiệu
    const root = await mount(<DataTab />)
    const option = [...root.querySelectorAll<HTMLOptionElement>('#hook-afterCreate option')].find((o) => o.value === 'wf1')!
    expect(option.disabled).toBe(true)
    expect(option.textContent).toContain('đang dùng cho giao diện')
  })
})
