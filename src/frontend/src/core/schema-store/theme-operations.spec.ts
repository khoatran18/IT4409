import { createEmptyProject } from '@codeflow/schema'
import { describe, expect, it } from 'vitest'
import { isValidAccent, resetTheme, setThemeAccent, setThemeRadius, themeCssVars, themeOf } from './theme-operations'

describe('theme-operations', () => {
  it('project cũ chưa có theme dùng mặc định', () => {
    expect(themeOf(createEmptyProject('x'))).toEqual({ accent: '#2563eb', radius: 6 })
  })

  it('đổi màu hợp lệ, bỏ qua mã sai', () => {
    const p = createEmptyProject('x')
    expect(themeOf(setThemeAccent(p, '#C4501B')).accent).toBe('#c4501b')
    expect(setThemeAccent(p, 'xanh')).toBe(p)
    expect(isValidAccent('#fff')).toBe(false)
    expect(isValidAccent('#112233')).toBe(true)
  })

  it('bo góc được làm tròn và kẹp trong 0..16', () => {
    const p = createEmptyProject('x')
    expect(themeOf(setThemeRadius(p, 99)).radius).toBe(16)
    expect(themeOf(setThemeRadius(p, -3)).radius).toBe(0)
    expect(themeOf(setThemeRadius(p, 7.6)).radius).toBe(8)
    expect(setThemeRadius(p, Number.NaN)).toBe(p)
  })

  it('đổi màu giữ bo góc và ngược lại; reset xóa theme', () => {
    let p = setThemeRadius(createEmptyProject('x'), 12)
    p = setThemeAccent(p, '#15803d')
    expect(themeOf(p)).toEqual({ accent: '#15803d', radius: 12 })
    expect(resetTheme(p).theme).toBeUndefined()
  })

  it('biến CSS: chữ trên nút đổi theo độ sáng của màu nhấn', () => {
    expect(themeCssVars({ accent: '#2563eb', radius: 4 })['--accent-contrast']).toBe('#ffffff')
    expect(themeCssVars({ accent: '#facc15', radius: 4 })['--accent-contrast']).toBe('#111111')
    expect(themeCssVars({ accent: '#2563eb', radius: 4 })['--radius']).toBe('4px')
  })
})
