// [CodeFlow · frontend Studio]
// Phần đầu trang (tiêu đề, nút hành động) dùng chung của Studio.

import type { ReactNode } from 'react'
import './ui.css'

interface PageHeaderProps {
  title: string
  children?: ReactNode
}

/** Tiêu đề trang + khu vực nút hành động bên phải. */
export function PageHeader({ title, children }: PageHeaderProps) {
  return (
    <header className="ui-page-header">
      <h1>{title}</h1>
      {children && <div className="ui-page-header__actions">{children}</div>}
    </header>
  )
}
