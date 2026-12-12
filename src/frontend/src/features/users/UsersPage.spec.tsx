// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { click, flush, mount, setValue, unmountAll } from '../../shared/testing/dom'
import { useAuthStore } from '../auth'
import { usersApi, type Account } from './api'
import { UsersPage } from './UsersPage'

const accounts: Account[] = [
  { id: 'a', email: 'admin@x.com', role: 'admin', createdAt: '2026-10-01T00:00:00Z' },
  { id: 'b', email: 'staff@x.com', role: 'staff', createdAt: '2026-10-02T00:00:00Z' },
]

const button = (root: HTMLElement, text: string) => [...root.querySelectorAll('button')].find((b) => b.textContent === text)!

async function open() {
  const root = await mount(<UsersPage />)
  await flush()
  return root
}

describe('UsersPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    useAuthStore.setState({ user: { id: 'a', email: 'admin@x.com', role: 'admin' } })
    vi.spyOn(usersApi, 'list').mockResolvedValue(accounts)
  })
  afterEach(unmountAll)

  it('admin thấy danh sách tài khoản và form tạo', async () => {
    const root = await open()
    expect(root.textContent).toContain('admin@x.com')
    expect(root.querySelector('input[name="accountEmail"]')).not.toBeNull()
  })

  it('role gồm cả admin', async () => {
    const root = await open()
    const options = [...root.querySelectorAll('select[name="accountRole"] option')].map((o) => o.textContent)
    expect(options).toEqual(['user', 'staff', 'admin'])
  })

  it('không phải admin thì không gọi API và chỉ thấy thông báo', async () => {
    useAuthStore.setState({ user: { id: 'm', email: 'staff@x.com', role: 'staff' } })
    const root = await open()
    expect(usersApi.list).not.toHaveBeenCalled()
    expect(root.querySelector('form')).toBeNull()
    expect(root.querySelector('[role="alert"]')).not.toBeNull()
  })

  it('kiểm tra đầu vào trước khi gọi API', async () => {
    const create = vi.spyOn(usersApi, 'create')
    const root = await open()
    await setValue(root.querySelector<HTMLInputElement>('input[name="accountEmail"]')!, 'n@x.com')
    await setValue(root.querySelector<HTMLInputElement>('input[name="accountPassword"]')!, '123')
    await click(button(root, 'Tạo tài khoản'))
    expect(create).not.toHaveBeenCalled()
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('8 byte')
  })

  it('email sai, role ngoài danh sách và mật khẩu quá 72 byte khóa nút tạo', async () => {
    const root = await open()
    const email = root.querySelector<HTMLInputElement>('input[name="accountEmail"]')!
    const password = root.querySelector<HTMLInputElement>('input[name="accountPassword"]')!
    const role = root.querySelector<HTMLSelectElement>('select[name="accountRole"]')!
    await setValue(email, 'n@-x.com')
    await setValue(password, '😀'.repeat(19))
    expect(email.getAttribute('aria-invalid')).toBe('true')
    expect(password.getAttribute('aria-invalid')).toBe('true')
    expect(button(root, 'Tạo tài khoản').disabled).toBe(true)
    await setValue(email, 'n@x.com')
    await setValue(password, '😀'.repeat(18))
    expect(button(root, 'Tạo tài khoản').disabled).toBe(false)
    await setValue(role, 'superadmin')
    expect(role.getAttribute('aria-invalid')).toBe('true')
    expect(button(root, 'Tạo tài khoản').disabled).toBe(true)
    await setValue(role, 'staff')
    expect(button(root, 'Tạo tài khoản').disabled).toBe(false)
  })

  it('lỗi 422 gắn cạnh ô mật khẩu và dịch thông báo mặc định', async () => {
    vi.spyOn(usersApi, 'create').mockRejectedValue(Object.assign(new Error('422'), {
      isAxiosError: true,
      response: { status: 422, data: { error: { code: 'VALIDATION_ERROR', message: 'Bad input',
        details: [{ path: 'body.password', message: 'password must be shorter than or equal to 72 characters' }],
      } } },
    }))
    const root = await open()
    const password = root.querySelector<HTMLInputElement>('input[name="accountPassword"]')!
    await setValue(root.querySelector<HTMLInputElement>('input[name="accountEmail"]')!, 'n@x.com')
    await setValue(password, 'password123')
    await click(button(root, 'Tạo tài khoản'))
    await flush()
    expect(document.getElementById(password.getAttribute('aria-describedby')!)?.textContent).toBe('Tối đa 72 ký tự')
    expect(root.textContent).not.toContain('Bad input')
  })

  it('tạo tài khoản admin mới', async () => {
    const create = vi.spyOn(usersApi, 'create').mockResolvedValue({ ...accounts[0], id: 'b', email: 'n@x.com' })
    const root = await open()
    await setValue(root.querySelector<HTMLInputElement>('input[name="accountEmail"]')!, ' n@x.com ')
    await setValue(root.querySelector<HTMLInputElement>('input[name="accountPassword"]')!, 'password123')
    await setValue(root.querySelector<HTMLSelectElement>('select[name="accountRole"]')!, 'admin')
    await click(button(root, 'Tạo tài khoản'))
    await flush()
    expect(create).toHaveBeenCalledWith({ email: 'n@x.com', password: 'password123', role: 'admin' })
    expect(root.querySelector('[role="status"]')?.textContent).toContain('n@x.com')
  })

  it('hiện lỗi từ server (email trùng)', async () => {
    vi.spyOn(usersApi, 'create').mockRejectedValue(
      Object.assign(new Error('409'), {
        isAxiosError: true,
        response: { status: 409, data: { error: { code: 'CONFLICT', message: 'Email đã được đăng ký' } } },
      }),
    )
    const root = await open()
    await setValue(root.querySelector<HTMLInputElement>('input[name="accountEmail"]')!, 'n@x.com')
    await setValue(root.querySelector<HTMLInputElement>('input[name="accountPassword"]')!, 'password123')
    await click(button(root, 'Tạo tài khoản'))
    await flush()
    expect(root.querySelector('[role="alert"]')?.textContent).toBe('Email đã được đăng ký')
  })

  it('đổi role tài khoản khác, không đổi được role của chính mình', async () => {
    const update = vi.spyOn(usersApi, 'updateRole').mockResolvedValue({ id: 'b', email: 'staff@x.com', role: 'admin' })
    const root = await open()
    expect(root.querySelector<HTMLSelectElement>('select[aria-label="Role của admin@x.com"]')!.disabled).toBe(true)
    await setValue(root.querySelector<HTMLSelectElement>('select[aria-label="Role của staff@x.com"]')!, 'admin')
    await flush()
    expect(update).toHaveBeenCalledWith('b', 'admin')
    expect(root.querySelector('[role="status"]')?.textContent).toContain('staff@x.com')
  })

  it('hiện lỗi khi server từ chối đổi role', async () => {
    vi.spyOn(usersApi, 'updateRole').mockRejectedValue(
      Object.assign(new Error('403'), {
        isAxiosError: true,
        response: { status: 403, data: { error: { code: 'FORBIDDEN', message: 'Không thể đổi role của chính mình' } } },
      }),
    )
    const root = await open()
    await setValue(root.querySelector<HTMLSelectElement>('select[aria-label="Role của staff@x.com"]')!, 'user')
    await flush()
    expect(root.querySelector('[role="alert"]')?.textContent).toBe('Không thể đổi role của chính mình')
  })
})
