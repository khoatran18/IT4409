// @vitest-environment jsdom
import { createEmptyProject, inventorySample, schoolAdminSample } from '@codeflow/schema'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useSchemaStore } from '../../core/schema-store'
import { blur, click, mount, setValue, unmountAll } from '../../shared/testing/dom'
import { RolesTab } from './RolesTab'

const project = () => useSchemaStore.getState().project
const button = (root: HTMLElement, text: string) => [...root.querySelectorAll('button')].find((b) => b.textContent === text)!
const byLabel = <T extends HTMLElement>(root: HTMLElement, label: string) => root.querySelector<T>(`[aria-label="${label}"]`)!

describe('RolesTab', () => {
  beforeEach(() => useSchemaStore.getState().load(structuredClone(schoolAdminSample)))
  afterEach(unmountAll)

  it('liệt kê role theo thứ bậc; admin và user không có nút xóa', async () => {
    useSchemaStore.getState().load(structuredClone(inventorySample))
    const root = await mount(<RolesTab />)
    const items = [...root.querySelectorAll('.roles-list li')]
    expect(items).toHaveLength(3)
    expect(items[0].textContent).toContain('admin')
    expect(items[2].textContent).toContain('user')
    expect(byLabel(root, 'Xóa role manager')).not.toBeNull()
    expect(root.querySelector('[aria-label="Xóa role admin"]')).toBeNull()
    expect(root.querySelector('[aria-label="Xóa role user"]')).toBeNull()
  })

  it('thêm role, chặn tên trùng và tên sai', async () => {
    const root = await mount(<RolesTab />)
    const input = byLabel<HTMLInputElement>(root, 'Tên role mới')
    await setValue(input, 'Admin')
    expect(root.querySelector('.roles-add .roles-error')?.textContent).toContain('trùng')
    expect(button(root, 'Thêm role').disabled).toBe(true)
    await setValue(input, '9x')
    expect(button(root, 'Thêm role').disabled).toBe(true)
    await setValue(input, 'staff')
    await click(button(root, 'Thêm role'))
    expect(project().roles).toEqual(['admin', 'staff', 'user'])
    expect(input.value).toBe('')
    expect(byLabel(root, 'ownerOnly: Student')).not.toBeNull()
  })

  it('tên role nhận 50 ký tự, chặn tên quá dài và tên dành riêng', async () => {
    const root = await mount(<RolesTab />)
    const input = byLabel<HTMLInputElement>(root, 'Tên role mới')
    for (const invalid of ['a'.repeat(51), 'constructor', 'quản-trị']) {
      await setValue(input, invalid)
      expect(input.getAttribute('aria-invalid')).toBe('true')
      expect(button(root, 'Thêm role').disabled).toBe(true)
    }
    const valid = 'a'.repeat(50)
    await setValue(input, valid)
    await click(button(root, 'Thêm role'))
    expect(project().roles).toContain(valid)
  })

  it('đổi tên, dời và xóa role tùy chọn', async () => {
    useSchemaStore.getState().load(structuredClone(inventorySample))
    const root = await mount(<RolesTab />)
    const input = byLabel<HTMLInputElement>(root, 'Tên role manager')
    await setValue(input, 'lead')
    await blur(input)
    expect(project().roles).toEqual(['admin', 'lead', 'user'])
    expect(project().permissions.Product).toMatchObject({ lead: 'CRU' })
    await click(byLabel(root, 'Xóa role lead'))
    expect(project().roles).toEqual(['admin', 'user'])
    expect(JSON.stringify(project().permissions)).not.toContain('lead')
  })

  it('ma trận: admin cố định, bật/tắt từng quyền và hàng/cột', async () => {
    const root = await mount(<RolesTab />)
    expect(byLabel<HTMLInputElement>(root, 'Student admin C').disabled).toBe(true)
    expect(byLabel<HTMLInputElement>(root, 'Student admin D').checked).toBe(true)
    expect(byLabel<HTMLInputElement>(root, 'Student user R').checked).toBe(true)
    expect(byLabel<HTMLInputElement>(root, 'Student user U').checked).toBe(false)

    await click(byLabel(root, 'Student user U'))
    expect(project().permissions.Student).toEqual({ admin: 'CRUD', user: 'RU' })
    await click(byLabel(root, 'Student user R'))
    expect(project().permissions.Student.user).toBe('U')

    await click(byLabel(root, 'Cho user toàn quyền mọi entity'))
    expect(project().permissions.Student.user).toBe('CRUD')
    await click(byLabel(root, 'Bỏ hết quyền trên Student'))
    expect(project().permissions.Student).toEqual({ admin: 'CRUD', user: '' })
  })

  it('ownerOnly và allowSelfRegister', async () => {
    const root = await mount(<RolesTab />)
    await click(byLabel(root, 'ownerOnly: Student'))
    expect(project().entities[0].ownerOnly).toBe(true)
    await click(root.querySelector<HTMLInputElement>('.roles-check input')!)
    expect(project().auth.allowSelfRegister).toBe(true)
  })

  it('project chưa có entity báo cách thêm', async () => {
    useSchemaStore.getState().load(createEmptyProject('t'))
    const root = await mount(<RolesTab />)
    expect(root.textContent).toContain('Chưa có entity nào')
    expect(root.querySelector('table')).toBeNull()
  })
})
