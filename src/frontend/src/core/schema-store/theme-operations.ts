// [CodeFlow · frontend Studio]
// Thao tác thuần trên theme của app sinh ra (màu nhấn, bo góc) cho tab Giao diện.

import { DEFAULT_THEME, resolveTheme, themeSchema, type ProjectSchema, type Theme } from '@codeflow/schema'

/** Các bộ màu nhấn có sẵn để chọn nhanh */
export const THEME_PRESETS: { id: string; label: string; accent: string }[] = [
  { id: 'blue', label: 'Xanh dương', accent: '#2563eb' },
  { id: 'ember', label: 'Ember (cam)', accent: '#c4501b' },
  { id: 'green', label: 'Xanh lục', accent: '#15803d' },
  { id: 'violet', label: 'Tím', accent: '#6d28d9' },
  { id: 'rose', label: 'Hồng đỏ', accent: '#be123c' },
  { id: 'slate', label: 'Xám đen', accent: '#334155' },
]

export const RADIUS_RANGE = { min: 0, max: 16 } as const

/** Theme đầy đủ của project (project cũ chưa có thì dùng mặc định). */
export function themeOf(project: ProjectSchema): Theme {
  return resolveTheme(project.theme)
}

export function isValidAccent(value: string): boolean {
  return themeSchema.shape.accent.safeParse(value).success
}

/** Đổi màu nhấn; mã màu sai thì giữ nguyên project. */
export function setThemeAccent(project: ProjectSchema, accent: string): ProjectSchema {
  if (!isValidAccent(accent)) return project
  return { ...project, theme: { ...themeOf(project), accent: accent.toLowerCase() } }
}

/** Đổi độ bo góc (làm tròn, kẹp trong khoảng cho phép). */
export function setThemeRadius(project: ProjectSchema, radius: number): ProjectSchema {
  if (!Number.isFinite(radius)) return project
  const value = Math.min(RADIUS_RANGE.max, Math.max(RADIUS_RANGE.min, Math.round(radius)))
  return { ...project, theme: { ...themeOf(project), radius: value } }
}

export function resetTheme(project: ProjectSchema): ProjectSchema {
  const next = { ...project }
  delete next.theme
  return next
}

export { DEFAULT_THEME }

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

/** Biến CSS để bản xem trước dùng đúng màu/bo góc của app sinh ra. */
export function themeCssVars(theme: Theme): Record<string, string> {
  return {
    '--accent': theme.accent,
    '--accent-hover': `color-mix(in srgb, ${theme.accent} 85%, black)`,
    '--accent-bg': `color-mix(in srgb, ${theme.accent} 14%, var(--bg))`,
    '--accent-contrast': luminance(theme.accent) > 0.5 ? '#111111' : '#ffffff',
    '--radius': `${theme.radius}px`,
    '--radius-lg': `${theme.radius}px`,
  }
}
