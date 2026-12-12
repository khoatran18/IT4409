// [CodeFlow · frontend Studio]
// Nút bấm dùng chung của giao diện Studio.

import type { LucideIcon } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'
import './ui.css'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary'
  /** Icon hiển thị trước chữ. */
  icon?: LucideIcon
}

export function Button({ variant = 'primary', icon: Icon, className = '', children, ...props }: ButtonProps) {
  return (
    <button className={`ui-button ui-button--${variant} ${className}`} {...props}>
      {Icon && <Icon size={15} aria-hidden />}
      {children}
    </button>
  )
}
