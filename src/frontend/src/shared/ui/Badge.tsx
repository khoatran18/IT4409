// [CodeFlow · frontend Studio]
// Nhãn nhỏ (tông trung tính hoặc nhấn) dùng chung trong Studio.

import type { HTMLAttributes } from 'react'
import './ui.css'

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: 'neutral' | 'accent'
}

export function Badge({ tone = 'neutral', className = '', ...props }: BadgeProps) {
  return <span className={`ui-badge ui-badge--${tone} ${className}`} {...props} />
}
