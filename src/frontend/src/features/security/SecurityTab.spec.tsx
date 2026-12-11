// @vitest-environment jsdom
import { createEmptyProject } from '@codeflow/schema'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { middlewareOf, useSchemaStore } from '../../core/schema-store'
import { click, mount, setValue, unmountAll } from '../../shared/testing/dom'
import { SecurityTab } from './SecurityTab'

const m = () => middlewareOf(useSchemaStore.getState().project)
const byLabel = <T extends HTMLElement>(root: HTMLElement, label: string) => root.querySelector<T>(`[aria-label="${label}"]`)!
const button = (root: HTMLElement, text: string) =>
  [...root.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLElement

describe('SecurityTab', () => {
  beforeEach(() => useSchemaStore.getState().load(createEmptyProject('Demo')))
  afterEach(unmountAll)

  it('mặc định bật log, giới hạn, khóa đăng nhập, header; CORS tắt', async () => {
    const root = await mount(<SecurityTab />)
    expect(byLabel<HTMLInputElement>(root, 'Ghi log request').checked).toBe(true)
    expect(byLabel<HTMLInputElement>(root, 'Giới hạn số request').checked).toBe(true)
    expect(byLabel<HTMLInputElement>(root, 'Khóa tạm khi đăng nhập sai').checked).toBe(true)
    expect(byLabel<HTMLInputElement>(root, 'Header bảo mật').checked).toBe(true)
    expect(byLabel<HTMLInputElement>(root, 'CORS').checked).toBe(false)
    expect(root.textContent).toContain('Luôn bật, không tắt được')
  })

  it('tắt một middleware thì ẩn ô cấu hình và lưu vào project', async () => {
    const root = await mount(<SecurityTab />)
    expect(byLabel(root, 'Giới hạn chung')).not.toBeNull()
    await click(byLabel(root, 'Giới hạn số request'))
    expect(m().rateLimit.enabled).toBe(false)
    expect(root.querySelector('[aria-label="Giới hạn chung"]')).toBeNull()
  })

  it('ô số chốt khi rời ô và được kẹp trong khoảng', async () => {
    const root = await mount(<SecurityTab />)
    const input = byLabel<HTMLInputElement>(root, 'Giới hạn chung')
    await setValue(input, '5')
    expect(m().rateLimit.perMinute).toBe(100)
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    await Promise.resolve()
    expect(m().rateLimit.perMinute).toBe(10)
  })

  it('CORS: bật thì cảnh báo thiếu origin, thêm origin hợp lệ, từ chối origin sai, xóa origin', async () => {
    const root = await mount(<SecurityTab />)
    await click(byLabel(root, 'CORS'))
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('ít nhất một origin')

    await setValue(byLabel(root, 'Origin mới'), '*')
    await click(button(root, 'Thêm'))
    expect(root.textContent).toContain('Dạng https://')
    expect(m().cors.origins).toEqual([])

    await setValue(byLabel(root, 'Origin mới'), 'https://app.example.com')
    await click(button(root, 'Thêm'))
    expect(m().cors.origins).toEqual(['https://app.example.com'])
    expect(root.querySelector('[role="alert"]')).toBeNull()

    await click(byLabel(root, 'Xóa https://app.example.com'))
    expect(m().cors.origins).toEqual([])
  })

  it('chọn thời hạn token và về mặc định', async () => {
    const root = await mount(<SecurityTab />)
    await setValue(byLabel(root, 'Access token sống'), '1h')
    await setValue(byLabel(root, 'Refresh token sống'), '30d')
    expect(m().session).toEqual({ accessTtl: '1h', refreshTtl: '30d' })
    await click(button(root, 'Về mặc định'))
    expect(m().session).toEqual({ accessTtl: '15m', refreshTtl: '7d' })
    expect(useSchemaStore.getState().project.middleware).toBeUndefined()
  })
})
