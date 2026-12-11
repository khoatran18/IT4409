import type { HTMLAttributes } from 'react'
import './ui.css'

interface AlertProps extends HTMLAttributes<HTMLDivElement> {
  tone?: 'error' | 'info'
}

export function Alert({ tone = 'error', className = '', ...props }: AlertProps) {
  return <div role={tone === 'error' ? 'alert' : 'status'} className={`ui-alert ui-alert--${tone} ${className}`} {...props} />
}
