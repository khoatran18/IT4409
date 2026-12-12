// @vitest-environment jsdom
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { click, flush, mount, setValue, unmountAll } from '../../../shared/testing/dom'
import { AuthForm } from './AuthForm'

function open(onSubmit: (email: string, password: string) => Promise<void>) {
  const router = createMemoryRouter([
    { path: '/', element: <p>Đã đăng ký</p> },
    {
      path: '/register',
      element: <AuthForm title="Đăng ký" submitText="Tạo tài khoản" onSubmit={onSubmit}
        footer={{ text: 'Đã có tài khoản?', linkText: 'Đăng nhập', to: '/login' }} />,
    },
  ], { initialEntries: ['/register'] })
  return mount(<RouterProvider router={router} />)
}

describe('AuthForm', () => {
  afterEach(unmountAll)

  it('đăng ký kiểm tra email và số byte mật khẩu trước khi gửi', async () => {
    const send = vi.fn().mockResolvedValue(undefined)
    const root = await open(send)
    const email = root.querySelector<HTMLInputElement>('input[name="email"]')!
    const password = root.querySelector<HTMLInputElement>('input[name="password"]')!
    const submit = root.querySelector<HTMLButtonElement>('button[type="submit"]')!
    await setValue(email, 'a..b@example.com')
    await setValue(password, '🔒'.repeat(19))
    expect(email.getAttribute('aria-invalid')).toBe('true')
    expect(password.getAttribute('aria-invalid')).toBe('true')
    expect(submit.disabled).toBe(true)
    expect(send).not.toHaveBeenCalled()
    await setValue(email, 'a.b@example.com')
    await setValue(password, '🔒'.repeat(2))
    await click(submit)
    expect(send).toHaveBeenCalledWith('a.b@example.com', '🔒'.repeat(2))
  })

  it('sửa email giữ lỗi 422 của mật khẩu đến khi sửa đúng ô', async () => {
    const send = vi.fn().mockRejectedValue(Object.assign(new Error('422'), {
      isAxiosError: true,
      response: { status: 422, data: { error: { code: 'VALIDATION_ERROR', message: 'Bad input', details: [
        { path: 'email', message: 'Kiểm tra lại địa chỉ' },
        { path: 'password', message: 'Kiểm tra lại mật khẩu' },
      ] } } },
    }))
    const root = await open(send)
    const email = root.querySelector<HTMLInputElement>('input[name="email"]')!
    const password = root.querySelector<HTMLInputElement>('input[name="password"]')!
    const submit = root.querySelector<HTMLButtonElement>('button[type="submit"]')!
    await setValue(email, 'a@example.com')
    await setValue(password, '12345678')
    await click(submit)
    await flush()
    expect(email.getAttribute('aria-invalid')).toBe('true')
    expect(password.getAttribute('aria-invalid')).toBe('true')
    await setValue(email, 'b@example.com')
    expect(email.getAttribute('aria-invalid')).not.toBe('true')
    expect(password.getAttribute('aria-invalid')).toBe('true')
    expect(submit.disabled).toBe(true)
    await setValue(password, '123456789')
    expect(submit.disabled).toBe(false)
  })
})
