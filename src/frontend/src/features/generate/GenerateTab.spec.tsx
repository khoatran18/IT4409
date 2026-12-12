// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { click, flush, mount, setValue, unmountAll } from '../../shared/testing/dom'
import { initialProject, useSchemaStore } from '../../core/schema-store'
import { generateApi } from './api'
import { GenerateTab } from './GenerateTab'

const saveBlob = vi.hoisted(() => vi.fn())
vi.mock('../../shared/download', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../shared/download')>()),
  saveBlob,
}))

const submit = (root: HTMLElement) => click(root.querySelector<HTMLButtonElement>('button[type="submit"]')!)
const email = (root: HTMLElement) => root.querySelector<HTMLInputElement>('input[name="adminEmail"]')!
const password = (root: HTMLElement) => root.querySelector<HTMLInputElement>('input[name="adminPassword"]')!

function apiError(status: number, error: object) {
  return Object.assign(new Error('Request failed'), {
    isAxiosError: true,
    response: { status, data: new Blob([JSON.stringify({ error })]) },
  })
}

describe('GenerateTab', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    saveBlob.mockClear()
    localStorage.clear()
    useSchemaStore.getState().load(initialProject())
  })
  afterEach(unmountAll)

  it('kiểm tra schema: hiện vị trí, lỗi và cảnh báo', async () => {
    vi.spyOn(generateApi, 'validate').mockResolvedValue({
      valid: false,
      errors: [{ path: 'pages[0].components[1].props.entity', code: 'REQUIRED', message: 'Chưa chọn entity cho Table' }],
      warnings: [{ path: 'pages[0].components', code: 'REQUIRED', message: 'Trang chưa có component' }],
    })
    const root = await mount(<GenerateTab projectId="p1" dirty={false} />)
    await click([...root.querySelectorAll('button')].find((b) => b.textContent === 'Kiểm tra schema')!)
    await flush()
    expect(generateApi.validate).toHaveBeenCalledWith('p1')
    const text = root.textContent ?? ''
    expect(text).toContain('Lỗi (1)')
    expect(text).toContain('Design › Trang chủ › Entity')
    expect(text).toContain('Chưa chọn entity cho Table')
    expect(text).toContain('Cảnh báo (1)')
  })

  it('schema hợp lệ báo hợp lệ', async () => {
    vi.spyOn(generateApi, 'validate').mockResolvedValue({ valid: true, errors: [], warnings: [] })
    const root = await mount(<GenerateTab projectId="p1" dirty={false} />)
    await click([...root.querySelectorAll('button')].find((b) => b.textContent === 'Kiểm tra schema')!)
    await flush()
    expect(root.textContent).toContain('Schema hợp lệ')
  })

  it('chặn gửi khi email sai hoặc mật khẩu ngắn, ẩn/hiện mật khẩu', async () => {
    const generate = vi.spyOn(generateApi, 'generate')
    const root = await mount(<GenerateTab projectId="p1" dirty={false} />)
    await setValue(email(root), 'khong-phai-email')
    await setValue(password(root), '1234567')
    await submit(root)
    expect(root.textContent).toContain('Email không đúng định dạng')
    expect(root.textContent).toContain('ít nhất 8 byte')
    expect(generate).not.toHaveBeenCalled()

    expect(password(root).type).toBe('password')
    await click(root.querySelector<HTMLInputElement>('.generate-check input')!)
    expect(password(root).type).toBe('text')
  })

  it('Generate tải zip với tên file từ server, xóa mật khẩu và không lưu vào storage', async () => {
    const blob = new Blob(['zip'])
    const generate = vi.spyOn(generateApi, 'generate').mockResolvedValue({ blob, filename: 'shop.zip' })
    const root = await mount(<GenerateTab projectId="p1" dirty={false} />)
    await setValue(email(root), 'admin@shop.com')
    await setValue(password(root), 'Matkhau-123')
    await submit(root)
    await flush()
    expect(generate).toHaveBeenCalledWith('p1', { adminEmail: 'admin@shop.com', adminPassword: 'Matkhau-123' })
    expect(saveBlob).toHaveBeenCalledWith(blob, 'shop.zip')
    expect(root.textContent).toContain('Đã tải shop.zip')
    expect(password(root).value).toBe('')
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('Matkhau-123')
  })

  it('422 hiển thị danh sách lỗi của server', async () => {
    vi.spyOn(generateApi, 'generate').mockRejectedValue(
      apiError(422, {
        code: 'VALIDATION_ERROR',
        message: 'Schema không hợp lệ',
        details: [{ path: 'entities[0].name', message: 'Tên không hợp lệ' }],
      }),
    )
    const root = await mount(<GenerateTab projectId="p1" dirty={false} />)
    await setValue(email(root), 'admin@shop.com')
    await setValue(password(root), 'Matkhau-123')
    await submit(root)
    await flush()
    expect(saveBlob).not.toHaveBeenCalled()
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Schema không hợp lệ')
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Data › Entity 1 › Tên')
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Tên không hợp lệ')
  })

  it('workflow trống đang dùng và CORS thiếu địa chỉ chặn tạo mã', async () => {
    const project = initialProject()
    project.pages[0].events = { onLoad: 'wf1' }
    project.workflows = [{ id: 'wf1', nodes: [], edges: [] }]
    project.middleware = { cors: { enabled: true, origins: [] } }
    useSchemaStore.getState().load(project)
    const root = await mount(<GenerateTab projectId="p1" dirty={false} />)
    await setValue(email(root), 'admin@shop.com')
    await setValue(password(root), '12345678')
    expect(root.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true)
    expect(root.textContent).toContain('Thêm ít nhất một bước')
    expect(root.textContent).toContain('CORS cần ít nhất một origin')
  })

  it('khóa Generate khi bảng thiếu entity và cột dù thông tin quản trị hợp lệ', async () => {
    useSchemaStore.getState().add('p1', null, 'Table')
    const generate = vi.spyOn(generateApi, 'generate')
    const root = await mount(<GenerateTab projectId="p1" dirty={false} />)
    await setValue(email(root), 'admin@shop.com')
    await setValue(password(root), '12345678')
    expect(root.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true)
    expect(root.textContent).toContain('Chưa thể tạo mã')
    expect(root.textContent).toContain('Design › Trang chủ › Table')
    await submit(root)
    expect(generate).not.toHaveBeenCalled()
  })

  it('thống kê thiếu giá trị lọc chặn Generate cho đến khi điền đủ bộ lọc', async () => {
    const project = initialProject()
    project.entities.push({ name: 'Student', ownerOnly: false, fields: [{ name: 'age', type: 'number' }] })
    project.pages[0].components.push({ id: 'c1', type: 'Stat', props: { entity: 'Student', filterField: 'age' } })
    useSchemaStore.getState().load(project)
    const root = await mount(<GenerateTab projectId="p1" dirty={false} />)
    await setValue(email(root), 'admin@shop.com')
    await setValue(password(root), '12345678')
    expect(root.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true)
    expect(root.textContent).toContain('Giá trị lọc')
    expect(root.textContent).toContain('Chọn trường lọc và nhập giá trị')
    await act(async () => useSchemaStore.getState().setProps('c1', { filterValue: '18' }))
    expect(root.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false)
  })

  it('email admin kiểm tra đủ tên miền và dùng ký tự ASCII như lúc khởi chạy ứng dụng', async () => {
    const root = await mount(<GenerateTab projectId="p1" dirty={false} />)
    const submitButton = root.querySelector<HTMLButtonElement>('button[type="submit"]')!
    await setValue(password(root), '12345678')
    for (const value of ['admin@shop', 'a'.repeat(65) + '@shop.com', 'quảntrị@shop.com']) {
      await setValue(email(root), value)
      expect(email(root).getAttribute('aria-invalid')).toBe('true')
      expect(submitButton.disabled).toBe(true)
    }
    await setValue(email(root), 'a'.repeat(64) + '@shop.com')
    expect(submitButton.disabled).toBe(false)
  })

  it('mật khẩu admin kiểm tra số byte, khoảng trắng và ký tự không hợp lệ', async () => {
    const root = await mount(<GenerateTab projectId="p1" dirty={false} />)
    const submitButton = root.querySelector<HTMLButtonElement>('button[type="submit"]')!
    await setValue(email(root), 'admin@shop.com')
    for (const value of ['1234567', 'ế'.repeat(25), '        ', "password'"]) {
      await setValue(password(root), value)
      expect(password(root).getAttribute('aria-invalid')).toBe('true')
      expect(submitButton.disabled).toBe(true)
    }
    for (const value of ['12345678', 'ế'.repeat(24)]) {
      await setValue(password(root), value)
      expect(password(root).getAttribute('aria-invalid')).not.toBe('true')
      expect(submitButton.disabled).toBe(false)
    }
  })

  it('lỗi 422 của email admin gắn cạnh ô và hết khi sửa', async () => {
    vi.spyOn(generateApi, 'generate').mockRejectedValue(apiError(422, {
      code: 'VALIDATION_ERROR', message: 'Validation failed',
      details: [{ path: 'adminEmail', message: 'Email này không dùng được' }],
    }))
    const root = await mount(<GenerateTab projectId="p1" dirty={false} />)
    await setValue(email(root), 'admin@shop.com')
    await setValue(password(root), '12345678')
    await submit(root)
    await flush()
    expect(document.getElementById(email(root).getAttribute('aria-describedby')!)?.textContent).toBe('Email này không dùng được')
    expect(root.textContent).not.toContain('Validation failed')
    await setValue(email(root), 'admin2@shop.com')
    expect(email(root).getAttribute('aria-invalid')).not.toBe('true')
  })

  it('có thay đổi chưa lưu thì khóa nút và nhắc lưu', async () => {
    const root = await mount(<GenerateTab projectId="p1" dirty />)
    expect(root.textContent).toContain('Hãy lưu dự án')
    expect(root.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true)
  })
})
