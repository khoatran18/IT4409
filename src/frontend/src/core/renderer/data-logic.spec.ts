import type { Entity } from '@codeflow/schema'
import { describe, expect, it } from 'vitest'
import { applyFilters, computeGroups, computeStat, MAX_GROUPS } from './data-logic'
import type { SampleRow } from './sample-data'

const entity: Entity = {
  name: 'Order',
  ownerOnly: false,
  fields: [
    { name: 'code', type: 'string' },
    { name: 'total', type: 'number' },
    { name: 'status', type: 'enum', options: ['new', 'paid'] },
    { name: 'paid', type: 'boolean' },
    { name: 'day', type: 'date' },
  ],
}

const rows: SampleRow[] = [
  { id: '1', code: 'DH-1', total: 10, status: 'new', paid: false, day: '2025-01-05' },
  { id: '2', code: 'DH-2', total: 90, status: 'paid', paid: true, day: '2025-02-10' },
  { id: '3', code: 'ab-3', total: 500, status: 'paid', paid: true, day: '2025-03-15' },
]

const ids = (list: SampleRow[]) => list.map((r) => r.id)

describe('applyFilters', () => {
  it('chuỗi: chứa, không phân biệt hoa thường', () => {
    expect(ids(applyFilters(entity, rows, { code: 'dh' }))).toEqual(['1', '2'])
  })

  it('enum và boolean: bằng', () => {
    expect(ids(applyFilters(entity, rows, { status: 'paid' }))).toEqual(['2', '3'])
    expect(ids(applyFilters(entity, rows, { paid: 'false' }))).toEqual(['1'])
  })

  it('number và date: khoảng, bỏ trống một đầu được', () => {
    expect(ids(applyFilters(entity, rows, { total: { from: '50', to: '100' } }))).toEqual(['2'])
    expect(ids(applyFilters(entity, rows, { total: { from: '50' } }))).toEqual(['2', '3'])
    expect(ids(applyFilters(entity, rows, { day: { to: '2025-02-10' } }))).toEqual(['1', '2'])
  })

  it('nhiều ô lọc kết hợp bằng AND; ô trống và field lạ bị bỏ qua', () => {
    expect(ids(applyFilters(entity, rows, { status: 'paid', total: { from: '100' } }))).toEqual(['3'])
    expect(ids(applyFilters(entity, rows, { code: '', ghost: 'x' }))).toHaveLength(3)
  })
})

describe('computeStat', () => {
  it('count đếm tất cả hoặc theo điều kiện', () => {
    expect(computeStat(entity, rows, 'count', undefined)).toBe(3)
    expect(computeStat(entity, rows, 'count', undefined, { field: 'status', value: 'paid' })).toBe(2)
  })

  it('sum, avg, min, max trên field number', () => {
    expect(computeStat(entity, rows, 'sum', 'total')).toBe(600)
    expect(computeStat(entity, rows, 'avg', 'total')).toBe(200)
    expect(computeStat(entity, rows, 'min', 'total')).toBe(10)
    expect(computeStat(entity, rows, 'max', 'total', { field: 'status', value: 'new' })).toBe(10)
  })

  it('không có hàng khớp: sum là 0, các metric còn lại null; field sai kiểu là null', () => {
    const none = { field: 'code', value: 'zzz' }
    expect(computeStat(entity, rows, 'sum', 'total', none)).toBe(0)
    expect(computeStat(entity, rows, 'avg', 'total', none)).toBeNull()
    expect(computeStat(entity, rows, 'sum', 'code')).toBeNull()
    expect(computeStat(entity, rows, 'sum', undefined)).toBeNull()
  })
})

describe('computeGroups', () => {
  it('gom theo enum, count, xếp theo giá trị giảm dần rồi theo nhãn', () => {
    expect(computeGroups(entity, rows, 'status', 'count', undefined)).toEqual([
      { key: 'paid', label: 'paid', value: 2 },
      { key: 'new', label: 'new', value: 1 },
    ])
  })

  it('sum/avg/max của field số theo từng nhóm', () => {
    expect(computeGroups(entity, rows, 'status', 'sum', 'total').map((g) => g.value)).toEqual([590, 10])
    expect(computeGroups(entity, rows, 'status', 'avg', 'total').map((g) => g.value)).toEqual([295, 10])
    expect(computeGroups(entity, rows, 'status', 'max', 'total').map((g) => g.value)).toEqual([500, 10])
  })

  it('boolean có nhãn Có/Không', () => {
    const labels = computeGroups(entity, rows, 'paid', 'count', undefined).map((g) => g.label)
    expect(labels).toEqual(['Có', 'Không'])
  })

  it('date gom theo tháng và xếp theo thời gian', () => {
    const more = [...rows, { id: '4', code: 'x', total: 1, status: 'new', paid: false, day: '2025-02-28' }]
    expect(computeGroups(entity, more, 'day', 'count', undefined)).toEqual([
      { key: '2025-01', label: '2025-01', value: 1 },
      { key: '2025-02', label: '2025-02', value: 2 },
      { key: '2025-03', label: '2025-03', value: 1 },
    ])
  })

  it('giá trị trống vào nhóm "(trống)"', () => {
    const blank = [...rows, { id: '5', code: 'z', total: 5, status: '', paid: true, day: '2025-04-01' }]
    expect(computeGroups(entity, blank, 'status', 'count', undefined).map((g) => g.label)).toContain('(trống)')
  })

  it('áp điều kiện lọc trước khi gom', () => {
    const groups = computeGroups(entity, rows, 'status', 'count', undefined, { field: 'paid', value: 'true' })
    expect(groups).toEqual([{ key: 'paid', label: 'paid', value: 2 }])
  })

  it('field số hoặc field không tồn tại không gom được; metric số cần field số', () => {
    expect(computeGroups(entity, rows, 'total', 'count', undefined)).toEqual([])
    expect(computeGroups(entity, rows, 'ghost', 'count', undefined)).toEqual([])
    expect(computeGroups(entity, rows, 'status', 'sum', 'code').map((g) => g.value)).toEqual([null, null])
  })

  it('cắt ở MAX_GROUPS nhóm', () => {
    const many: SampleRow[] = Array.from({ length: MAX_GROUPS + 10 }, (_, i) => ({ id: String(i), code: `c${i}`, total: 1, status: 'new', paid: true, day: '2025-01-01' }))
    expect(computeGroups(entity, many, 'code', 'count', undefined)).toHaveLength(MAX_GROUPS)
  })
})
