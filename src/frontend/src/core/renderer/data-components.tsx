// [CodeFlow · frontend Studio]
// Cách vẽ các component dữ liệu (Table, Form, Stat, Chart) trong preview bằng dữ liệu mẫu giả.

import type { Entity, Field } from '@codeflow/schema'
import { useMemo, useState, type FormEvent } from 'react'
import { resolveProps } from '../registry'
import { usePreview } from './context'
import type { RendererProps } from './registry'
import { ChartView, type ChartKind } from './ChartView'
import { applyFilters, computeGroups, computeStat, filterableFields, GROUPABLE_TYPES, STAT_METRICS, type FilterInput, type StatMetric } from './data-logic'
import { formatCell, sampleRows, sampleValue, type SampleRow } from './sample-data'

function useEntity(name: unknown): Entity | undefined {
  const { project } = usePreview()
  return project.entities.find((e) => e.name === name)
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : []
}

function Warning({ children }: { children: string }) {
  return <div className="rp-unknown">{children}</div>
}

/** Ô lọc theo kiểu field, cùng cách chia như bộ lọc của app sinh ra */
function FilterControl({ field, value, onChange }: { field: Field; value: FilterInput | undefined; onChange: (v: FilterInput) => void }) {
  const text = typeof value === 'string' ? value : ''
  if (field.type === 'enum' || field.type === 'boolean' || field.type === 'ref') {
    const options = field.type === 'boolean' ? ['true', 'false'] : field.type === 'ref' ? refOptions(field) : (field.options ?? [])
    return (
      <select aria-label={`Lọc ${field.name}`} value={text} onChange={(e) => onChange(e.target.value)}>
        <option value="">Tất cả</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    )
  }
  if (field.type === 'number' || field.type === 'date') {
    const range = typeof value === 'object' ? value : {}
    const type = field.type === 'date' ? 'date' : 'number'
    return (
      <span className="rp-range">
        <input type={type} aria-label={`${field.name} từ`} value={range.from ?? ''} onChange={(e) => onChange({ ...range, from: e.target.value })} />
        <input type={type} aria-label={`${field.name} đến`} value={range.to ?? ''} onChange={(e) => onChange({ ...range, to: e.target.value })} />
      </span>
    )
  }
  return <input type="search" aria-label={`Lọc ${field.name}`} value={text} onChange={(e) => onChange(e.target.value)} />
}

export function DataTable({ node }: RendererProps) {
  const props = resolveProps(node)
  const { notify, fire } = usePreview()
  const entity = useEntity(props.entity)
  const seed = useMemo(() => (entity ? sampleRows(entity) : []), [entity])
  const [rows, setRows] = useState<SampleRow[]>(seed)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [filters, setFilters] = useState<Record<string, FilterInput | undefined>>({})

  if (!entity) return <Warning>Table: chưa chọn entity</Warning>
  const columns = strings(props.columns).filter((c) => entity.fields.some((f) => f.name === c))
  if (columns.length === 0) return <Warning>Table: chưa chọn cột</Warning>

  const actions = strings(props.actions)
  const pageSize = Math.max(1, Number(props.pageSize) || 10)
  const needle = query.trim().toLowerCase()
  const filterFields = filterableFields(entity).filter((f) => strings(props.filterFields).includes(f.name))
  const matched = applyFilters(entity, rows, filters)
  const filtered = needle
    ? matched.filter((row) => columns.some((c) => formatCell(row[c]).toLowerCase().includes(needle)))
    : matched
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = Math.min(page, pages)
  const visible = filtered.slice((current - 1) * pageSize, current * pageSize)

  return (
    <div className="rp-table-wrap">
      <input
        type="search"
        className="rp-search"
        placeholder="Tìm kiếm"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setPage(1)
        }}
      />
      {filterFields.length > 0 && (
        <div className="rp-filters">
          {filterFields.map((field) => (
            <label key={field.name} className="rp-filter">
              <span>{field.name}</span>
              <FilterControl
                field={field}
                value={filters[field.name]}
                onChange={(v) => {
                  setFilters((all) => ({ ...all, [field.name]: v }))
                  setPage(1)
                }}
              />
            </label>
          ))}
          <button type="button" onClick={() => { setFilters({}); setPage(1) }}>
            Xóa bộ lọc
          </button>
        </div>
      )}
      <table className="rp-table">
        <thead>
          <tr>
            {columns.map((c) => <th key={c}>{c}</th>)}
            {actions.length > 0 && <th />}
          </tr>
        </thead>
        <tbody>
          {visible.map((row) => (
            <tr key={row.id} onClick={() => void fire(node, 'onRowClick', { values: row, params: { id: row.id } })}>
              {columns.map((c) => <td key={c}>{formatCell(row[c])}</td>)}
              {actions.length > 0 && (
                <td className="rp-actions">
                  {actions.includes('edit') && (
                    <button type="button" onClick={(e) => { e.stopPropagation(); notify('Sửa bản ghi (giả lập)') }}>
                      Sửa
                    </button>
                  )}
                  {actions.includes('delete') && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setRows((all) => all.filter((r) => r.id !== row.id))
                      }}
                    >
                      Xóa
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
          {visible.length === 0 && (
            <tr>
              <td colSpan={columns.length + 1}>Không có dữ liệu</td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="rp-pager">
        <button type="button" disabled={current <= 1} onClick={() => setPage(current - 1)}>Trước</button>
        <span>Trang {current} / {pages}</span>
        <button type="button" disabled={current >= pages} onClick={() => setPage(current + 1)}>Sau</button>
      </div>
    </div>
  )
}

type Values = Record<string, string | boolean>

function initialValues(entity: Entity, editing: boolean): Values {
  const seed = editing ? sampleRows(entity, 1)[0] : undefined
  return Object.fromEntries(
    entity.fields.map((f) => [f.name, seed ? (seed[f.name] as string | boolean) : f.type === 'boolean' ? false : String(f.default ?? '')]),
  )
}

function validateField(field: Field, value: string | boolean | undefined): string | undefined {
  if (field.type === 'boolean') return undefined
  const text = String(value ?? '').trim()
  if (text === '') return field.required ? 'Bắt buộc nhập' : undefined
  if (field.type === 'number' && Number.isNaN(Number(text))) return 'Phải là số'
  return undefined
}

/** Nhãn mẫu của bản ghi liên quan, trùng với giá trị `ref` mà `sampleValue` sinh ra trong Table */
function refOptions(field: Field): string[] {
  return Array.from({ length: 5 }, (_, index) => String(sampleValue(field, index)))
}

function FieldInput({ field, value, onChange }: { field: Field; value: string | boolean; onChange: (v: string | boolean) => void }) {
  if (field.type === 'ref') {
    return (
      <select value={String(value)} onChange={(e) => onChange(e.target.value)}>
        <option value="">-- chọn {field.entity ?? 'bản ghi'} --</option>
        {refOptions(field).map((o) => <option key={o}>{o}</option>)}
      </select>
    )
  }
  if (field.type === 'boolean') {
    return <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
  }
  if (field.type === 'text') {
    return <textarea rows={3} value={String(value)} onChange={(e) => onChange(e.target.value)} />
  }
  if (field.type === 'enum') {
    return (
      <select value={String(value)} onChange={(e) => onChange(e.target.value)}>
        <option value="">-- chọn --</option>
        {(field.options ?? []).map((o) => <option key={o}>{o}</option>)}
      </select>
    )
  }
  const type = field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'
  return <input type={type} value={String(value)} onChange={(e) => onChange(e.target.value)} />
}

export function DataForm({ node }: RendererProps) {
  const props = resolveProps(node)
  const { notify, fire } = usePreview()
  const entity = useEntity(props.entity)
  const editing = props.mode === 'edit'
  const [values, setValues] = useState<Values>(() => (entity ? initialValues(entity, editing) : {}))
  const [errors, setErrors] = useState<Record<string, string>>({})

  if (!entity) return <Warning>Form: chưa chọn entity</Warning>

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!entity) return
    const next: Record<string, string> = {}
    for (const field of entity.fields) {
      const error = validateField(field, values[field.name])
      if (error) next[field.name] = error
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return
    if (node.events?.onSubmit) void fire(node, 'onSubmit', { values })
    else notify(`Đã lưu ${entity.name} (giả lập)`, 'success')
  }

  return (
    <form className="rp-form" onSubmit={submit} noValidate>
      {entity.fields.map((field) => (
        <label key={field.name} className={field.type === 'boolean' ? 'rp-field rp-check' : 'rp-field'}>
          <span>
            {field.name}
            {field.required ? ' *' : ''}
          </span>
          <FieldInput
            field={field}
            value={values[field.name] ?? ''}
            onChange={(v) => setValues((all) => ({ ...all, [field.name]: v }))}
          />
          {errors[field.name] && <span className="rp-error">{errors[field.name]}</span>}
        </label>
      ))}
      <button type="submit" className="rp-button rp-primary">{String(props.submitText ?? 'Lưu')}</button>
    </form>
  )
}

const formatStat = (value: number | null) =>
  value === null ? '-' : new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value)

/** Thẻ thống kê: tính trên dữ liệu mẫu của preview, cùng quy tắc với `/stats` của app sinh ra */
export function StatCard({ node }: RendererProps) {
  const props = resolveProps(node)
  const entity = useEntity(props.entity)
  const rows = useMemo(() => (entity ? sampleRows(entity) : []), [entity])
  if (!entity) return <Warning>Stat: chưa chọn entity</Warning>

  const metric = STAT_METRICS.includes(props.metric as StatMetric) ? (props.metric as StatMetric) : 'count'
  const field = typeof props.field === 'string' ? props.field : undefined
  if (metric !== 'count' && !entity.fields.some((f) => f.name === field && f.type === 'number')) {
    return <Warning>{`Stat: ${metric} cần chọn field kiểu number`}</Warning>
  }
  const filter = props.filterField ? { field: String(props.filterField), value: String(props.filterValue ?? '') } : undefined
  const label = props.label ? String(props.label) : metric === 'count' ? `Số ${entity.name}` : `${metric} ${field}`
  return (
    <div className="rp-stat">
      <div className="rp-stat-label">{label}</div>
      <div className="rp-stat-value">{formatStat(computeStat(entity, rows, metric, field, filter))}</div>
    </div>
  )
}

const CHART_KINDS: ChartKind[] = ['bar', 'pie', 'line']

/** Biểu đồ: gom dữ liệu mẫu theo một field và tính metric, cùng quy tắc với `/stats/group` của app sinh ra */
export function ChartCard({ node }: RendererProps) {
  const props = resolveProps(node)
  const entity = useEntity(props.entity)
  const rows = useMemo(() => (entity ? sampleRows(entity) : []), [entity])
  if (!entity) return <Warning>Chart: chưa chọn entity</Warning>

  const groupBy = typeof props.groupBy === 'string' ? props.groupBy : ''
  const by = entity.fields.find((f) => f.name === groupBy)
  if (!by || !(GROUPABLE_TYPES as readonly string[]).includes(by.type)) return <Warning>Chart: chọn field để gom nhóm (enum, ref, boolean, string hoặc date)</Warning>
  const metric = STAT_METRICS.includes(props.metric as StatMetric) ? (props.metric as StatMetric) : 'count'
  const field = typeof props.field === 'string' ? props.field : undefined
  if (metric !== 'count' && !entity.fields.some((f) => f.name === field && f.type === 'number')) {
    return <Warning>{`Chart: ${metric} cần chọn field kiểu number`}</Warning>
  }
  const filter = props.filterField ? { field: String(props.filterField), value: String(props.filterValue ?? '') } : undefined
  const kind = CHART_KINDS.includes(props.chartType as ChartKind) ? (props.chartType as ChartKind) : 'bar'
  const title = props.title ? String(props.title) : undefined
  return <ChartView kind={kind} title={title} data={computeGroups(entity, rows, groupBy, metric, field, filter)} />
}
