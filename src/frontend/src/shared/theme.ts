// [CodeFlow · frontend Studio]
// Chế độ sáng và tối của Studio, lưu lại lựa chọn.

import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark'

const STORAGE_KEY = 'codeflow.theme'

function systemTheme(): Theme {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function readTheme(): Theme {
  const attr = document.documentElement.dataset.theme
  return attr === 'dark' || attr === 'light' ? attr : systemTheme()
}

const listeners = new Set<() => void>()

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem(STORAGE_KEY, theme)
  } catch {
    /* bỏ qua: trình duyệt chặn localStorage */
  }
  listeners.forEach((l) => l())
}

/** Theme hiện tại (`data-theme` trên <html>, được gắn sớm bởi script trong index.html). */
export function useTheme(): [Theme, (theme: Theme) => void] {
  const theme = useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    readTheme,
    () => 'light' as Theme,
  )
  return [theme, setTheme]
}
