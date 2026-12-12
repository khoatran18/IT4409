// [CodeFlow · frontend Studio]
// Danh sách component kéo được; rê chuột hiện ngay chỉ dẫn (để làm gì, khác gì, ví dụ).

import { useDraggable } from '@dnd-kit/core'
import {
  BarChart3,
  Box,
  CheckSquare,
  Columns3,
  FormInput,
  Grid2x2,
  Heading,
  ListFilter,
  PieChart,
  MousePointerClick,
  PanelTop,
  Table2,
  TextCursorInput,
  Type,
  type LucideIcon,
} from 'lucide-react'
import { useState } from 'react'
import { list, type ComponentCategory, type ComponentDef } from '../../../core/registry'

export interface PaletteDragData {
  componentType: string
  label: string
}

const CATEGORIES: ComponentCategory[] = ['Layout', 'Basic', 'Data']

const ICONS: Record<string, LucideIcon> = {
  Text: Type,
  Heading,
  Button: MousePointerClick,
  Input: TextCursorInput,
  Select: ListFilter,
  Checkbox: CheckSquare,
  Container: Box,
  Grid: Grid2x2,
  Card: PanelTop,
  Table: Table2,
  Form: FormInput,
  Stat: BarChart3,
  Chart: PieChart,
}

interface Tip {
  text: string
  top: number
  left: number
}

function PaletteItem({ type, label, description, onTip }: { type: string; label: string; description?: string; onTip: (tip: Tip | null) => void }) {
  const Icon = ICONS[type] ?? Columns3
  const data: PaletteDragData = { componentType: type, label }
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: `palette-${type}`, data })
  // Chỉ dẫn hiện ngay khi rê chuột hoặc focus (title của trình duyệt phải chờ gần 1 giây), ẩn khi bắt đầu kéo
  function show(el: HTMLElement) {
    if (!description) return
    const rect = el.getBoundingClientRect()
    onTip({ text: description, top: rect.top, left: rect.right + 8 })
  }
  return (
    <li
      ref={setNodeRef}
      className={isDragging ? 'palette-item dragging' : 'palette-item'}
      {...listeners}
      {...attributes}
      aria-description={description}
      onMouseEnter={(e) => show(e.currentTarget)}
      onMouseLeave={() => onTip(null)}
      onFocus={(e) => show(e.currentTarget)}
      onBlur={() => onTip(null)}
      onPointerDown={(e) => {
        onTip(null)
        listeners?.onPointerDown?.(e)
      }}
    >
      <Icon size={15} aria-hidden />
      {label}
    </li>
  )
}

function matches(def: ComponentDef, query: string): boolean {
  const q = query.trim().toLowerCase()
  return !q || def.label.toLowerCase().includes(q) || def.type.toLowerCase().includes(q)
}

export function Palette() {
  const [query, setQuery] = useState('')
  const [tip, setTip] = useState<Tip | null>(null)
  const defs = list().filter((def) => matches(def, query))
  return (
    <aside className="panel">
      <h2>Component</h2>
      <input
        type="search"
        className="palette-search"
        placeholder="Tìm component"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {CATEGORIES.map((category) => {
        const group = defs.filter((def) => def.category === category)
        if (group.length === 0) return null
        return (
          <section key={category}>
            <h3 className="palette-group">{category}</h3>
            <ul className="palette-list">
              {group.map((def) => <PaletteItem key={def.type} type={def.type} label={def.label} description={def.description} onTip={setTip} />)}
            </ul>
          </section>
        )
      })}
      {defs.length === 0 && <p className="hint">Không có component phù hợp</p>}
      {tip && (
        <div className="palette-tip" role="tooltip" style={{ top: tip.top, left: tip.left }}>
          {tip.text}
        </div>
      )}
    </aside>
  )
}
