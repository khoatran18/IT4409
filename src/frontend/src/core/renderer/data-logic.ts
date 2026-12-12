// [CodeFlow · frontend Studio]
// Logic thuần của component dữ liệu trong preview: field lọc được, tính số liệu Stat, gom nhóm
// Chart.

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

export interface GroupStat {
  /** Giá trị gom nhóm (id với field ref, `YYYY-MM` với field date) */
  key: string
  /** Nhãn hiển thị */
  label: string
  /** Kết quả metric của nhóm; null khi nhóm không có giá trị số (avg, min, max) */
  value: number | null
}

/** Số nhóm tối đa trả về, trùng với giới hạn của `/stats/group` ở app sinh ra. */
export const MAX_GROUPS = 50

export const GROUPABLE_TYPES = ['enum', 'ref', 'boolean', 'string', 'date'] as const

const EMPTY_LABEL = '(trống)'

function groupOf(field: Field, cell: unknown): { key: string; label: string } {
  if (cell === undefined || cell === null || cell === '') return { key: '', label: EMPTY_LABEL }
  if (field.type === 'boolean') return { key: String(cell), label: cell === true || cell === 'true' ? 'Có' : 'Không' }
  if (field.type === 'date') {
    const month = String(cell).slice(0, 7)
    return { key: month, label: month }
  }
  return { key: String(cell), label: String(cell) }
}

/**
 * Gom hàng mẫu theo một field phân loại rồi tính metric cho từng nhóm, cùng quy tắc với `/stats/group` của app sinh ra:
 * field date gom theo tháng và xếp theo thời gian, các field khác xếp theo giá trị giảm dần; tối đa MAX_GROUPS nhóm.
 */
export function computeGroups(
  entity: Entity,
  rows: SampleRow[],
  groupBy: string,
  metric: StatMetric,
  field: string | undefined,
  filter?: { field: string; value: string },
): GroupStat[] {
  const by = entity.fields.find((f) => f.name === groupBy && (GROUPABLE_TYPES as readonly string[]).includes(f.type))
  if (!by) return []
  const scoped = filter && filter.field && filter.value !== '' ? applyFilters(entity, rows, { [filter.field]: filter.value }) : rows
  const buckets = new Map<string, { label: string; rows: SampleRow[] }>()
  for (const row of scoped) {
    const { key, label } = groupOf(by, row[by.name])
    const bucket = buckets.get(key) ?? { label, rows: [] }
    bucket.rows.push(row)
    buckets.set(key, bucket)
  }
  const groups = [...buckets.entries()].map(([key, bucket]) => ({
    key,
    label: bucket.label,
    value: computeStat(entity, bucket.rows, metric, field),
  }))
  const ordered =
    by.type === 'date'
      ? groups.sort((a, b) => a.key.localeCompare(b.key))
      : groups.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.label.localeCompare(b.label))
  return ordered.slice(0, MAX_GROUPS)
}
