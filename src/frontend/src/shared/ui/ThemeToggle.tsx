// [CodeFlow · frontend Studio]
// Nút chuyển chế độ sáng và tối.

import { Moon, Sun } from 'lucide-react'
import { useTheme } from '../theme'
import './ui.css'

/** Nút chuyển sáng/tối. */
export function ThemeToggle() {
  const [theme, setTheme] = useTheme()
  const next = theme === 'dark' ? 'light' : 'dark'
  const label = next === 'dark' ? 'Chuyển sang chế độ tối' : 'Chuyển sang chế độ sáng'
  return (
    <button type="button" className="ui-icon-button" aria-label={label} title={label} onClick={() => setTheme(next)}>
      {theme === 'dark' ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
    </button>
  )
}
