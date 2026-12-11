// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { click, flush, mount, setValue, unmountAll } from '../../shared/testing/dom'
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
  })
  afterEach(unmountAll)

  it('kiểm tra schema: hiện lỗi (path, message) và cảnh báo', async () => {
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
    expect(text).toContain('pages[0].components[1].props.entity')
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
    expect(root.textContent).toContain('ít nhất 8 ký tự')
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
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('entities[0].name')
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Tên không hợp lệ')
  })

  it('có thay đổi chưa lưu thì khóa nút và nhắc lưu', async () => {
    const root = await mount(<GenerateTab projectId="p1" dirty />)
    expect(root.textContent).toContain('Hãy lưu dự án')
    expect(root.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true)
  })
})
