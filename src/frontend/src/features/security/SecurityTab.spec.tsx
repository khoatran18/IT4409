// @vitest-environment jsdom
import { createEmptyProject } from '@codeflow/schema'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { middlewareOf, useSchemaStore } from '../../core/schema-store'
import { blur, click, mount, setValue, unmountAll } from '../../shared/testing/dom'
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

  it.each([
    ['Giới hạn chung', 'rateLimit', 'perMinute', 10, 100000, 100],
    ['Giới hạn đăng nhập', 'rateLimit', 'loginPerMinute', 1, 1000, 10],
    ['Số lần sai tối đa', 'loginLockout', 'maxAttempts', 3, 20, 5],
    ['Thời gian khóa', 'loginLockout', 'lockMinutes', 1, 1440, 15],
  ] as const)('kiểm tra số nguyên và hai đầu khoảng của %s', async (label, group, field, min, max, initial) => {
    const root = await mount(<SecurityTab />)
    const input = byLabel<HTMLInputElement>(root, label)
    for (const invalid of [String(min - 1), String(max + 1), '3.5', 'êf']) {
      await setValue(input, invalid)
      expect(input.getAttribute('aria-invalid')).toBe('true')
      expect(m()[group]).toHaveProperty(field, initial)
    }
    await blur(input)
    expect(input.value).toBe(String(initial))
    for (const valid of [min, max]) {
      await setValue(input, String(valid))
      expect(input.getAttribute('aria-invalid')).toBe('false')
      expect(m()[group]).toHaveProperty(field, valid)
    }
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

  it('CORS từ chối cổng sai và khóa thêm khi đủ 10 địa chỉ', async () => {
    const root = await mount(<SecurityTab />)
    await click(byLabel(root, 'CORS'))
    const input = byLabel<HTMLInputElement>(root, 'Origin mới')
    await setValue(input, 'https://example.com:65536')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(button(root, 'Thêm')).toHaveProperty('disabled', true)
    for (let i = 1; i <= 10; i++) {
      await setValue(input, `https://app${i}.example.com`)
      expect(button(root, 'Thêm')).toHaveProperty('disabled', false)
      await click(button(root, 'Thêm'))
    }
    await setValue(input, 'https://extra.example.com')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(root.textContent).toContain('Tối đa 10 địa chỉ')
    expect(m().cors.origins).toHaveLength(10)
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
