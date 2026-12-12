// [CodeFlow · frontend Studio]
// Khung thẻ dùng chung của giao diện Studio.

import type { HTMLAttributes } from 'react'
import './ui.css'

export function Card({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`ui-card ${className}`} {...props} />
}
