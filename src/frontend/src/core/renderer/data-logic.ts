import type { Entity, Field } from '@codeflow/schema'
import type { SampleRow } from './sample-data'

export type StatMetric = 'count' | 'sum' | 'avg' | 'min' | 'max'

export const STAT_METRICS: StatMetric[] = ['count', 'sum', 'avg', 'min', 'max']

/** Field có thể lọc: field khai báo cùng cột thời gian hệ thống (preview không có giá trị cho hai cột này) */
export function filterableFields(entity: Entity): Field[] {
  return [
    ...entity.fields,
    { name: 'createdAt', type: 'date' },
    { name: 'updatedAt', type: 'date' },
  ]
}

/** Ô lọc trong preview: chuỗi, hoặc khoảng cho number/date */
export type FilterInput = string | { from?: string; to?: string }

function matches(field: Field, cell: unknown, input: FilterInput): boolean {
  if (cell === undefined) return true
  if (field.type === 'number' || field.type === 'date') {
    const range = typeof input === 'string' ? { from: input, to: '' } : input
    const compare = (a: unknown, b: string) => (field.type === 'number' ? Number(a) - Number(b) : String(a).localeCompare(b))
    if (range.from && compare(cell, range.from) < 0) return false
    if (range.to && compare(cell, range.to) > 0) return false
    return true
  }
  const text = String(typeof cell === 'boolean' ? String(cell) : cell).toLowerCase()
  const needle = (typeof input === 'string' ? input : '').trim().toLowerCase()
  if (needle === '') return true
  return field.type === 'string' || field.type === 'text' ? text.includes(needle) : text === needle
}

/** Lọc hàng mẫu theo các ô lọc đang nhập (AND), giống quy tắc của API sinh ra: chuỗi chứa, còn lại bằng/khoảng */
export function applyFilters(entity: Entity, rows: SampleRow[], inputs: Record<string, FilterInput | undefined>): SampleRow[] {
  const fields = filterableFields(entity)
  return rows.filter((row) =>
    Object.entries(inputs).every(([name, input]) => {
      const field = fields.find((f) => f.name === name)
      return !field || input === undefined || matches(field, row[name], input)
    }),
  )
}

/** Giá trị của thẻ thống kê trên hàng mẫu; sum/count là 0 và avg/min/max là null khi không có hàng, như API thật */
export function computeStat(
  entity: Entity,
  rows: SampleRow[],
  metric: StatMetric,
  field: string | undefined,
  filter?: { field: string; value: string },
): number | null {
  const scoped = filter && filter.field && filter.value !== '' ? applyFilters(entity, rows, { [filter.field]: filter.value }) : rows
  if (metric === 'count') return scoped.length
  const column = entity.fields.find((f) => f.name === field && f.type === 'number')
  if (!column) return null
  const numbers = scoped.map((r) => Number(r[column.name])).filter((n) => !Number.isNaN(n))
  if (numbers.length === 0) return metric === 'sum' ? 0 : null
  switch (metric) {
    case 'sum':
      return numbers.reduce((a, b) => a + b, 0)
    case 'avg':
      return numbers.reduce((a, b) => a + b, 0) / numbers.length
    case 'min':
      return Math.min(...numbers)
    case 'max':
      return Math.max(...numbers)
  }
}
