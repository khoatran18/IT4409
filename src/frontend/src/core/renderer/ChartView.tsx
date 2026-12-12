// [CodeFlow · frontend Studio]
// Vẽ biểu đồ cột, tròn, đường bằng HTML và SVG thuần cho preview.

import type { GroupStat } from './data-logic'

export type ChartKind = 'bar' | 'pie' | 'line'

/** Bảng màu biểu đồ: cam đất làm màu chính, các màu còn lại trầm để không rối mắt. */
const CHART_COLORS = ['#c4501b', '#2f7d6d', '#c28a1b', '#6b5b95', '#4a7c9b', '#9a4a5a', '#7a8a3a', '#8a6a4a']

const formatNumber = (value: number | null) =>
  value === null ? '-' : new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value)

function Bars({ data }: { data: GroupStat[] }) {
  const max = Math.max(...data.map((d) => d.value ?? 0), 0)
  return (
    <div className="rp-chart-bars">
      {data.map((d, i) => (
        <div key={d.key} className="rp-chart-row">
          <span className="rp-chart-label" title={d.label}>
            {d.label}
          </span>
          <span className="rp-chart-track">
            <span
              className="rp-chart-bar"
              style={{ width: `${max > 0 ? ((d.value ?? 0) / max) * 100 : 0}%`, background: CHART_COLORS[i % CHART_COLORS.length] }}
            />
          </span>
          <span className="rp-chart-value">{formatNumber(d.value)}</span>
        </div>
      ))}
    </div>
  )
}

function Pie({ data }: { data: GroupStat[] }) {
  const total = data.reduce((sum, d) => sum + Math.max(d.value ?? 0, 0), 0)
  const radius = 40
  const circumference = 2 * Math.PI * radius
  let offset = 0
  return (
    <div className="rp-chart-pie">
      <svg viewBox="0 0 100 100" role="img" aria-label="Biểu đồ tròn" width="160" height="160">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="currentColor" strokeOpacity="0.1" strokeWidth="18" />
        {total > 0 &&
          data.map((d, i) => {
            const share = Math.max(d.value ?? 0, 0) / total
            const dash = share * circumference
            const circle = (
              <circle
                key={d.key}
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke={CHART_COLORS[i % CHART_COLORS.length]}
                strokeWidth="18"
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 50 50)"
              >
                <title>{`${d.label}: ${formatNumber(d.value)}`}</title>
              </circle>
            )
            offset += dash
            return circle
          })}
      </svg>
      <ul className="rp-chart-legend">
        {data.map((d, i) => (
          <li key={d.key}>
            <span className="rp-chart-swatch" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
            {d.label}
            <b>{formatNumber(d.value)}</b>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Line({ data }: { data: GroupStat[] }) {
  const width = 320
  const height = 140
  const pad = 16
  const max = Math.max(...data.map((d) => d.value ?? 0), 1)
  const x = (i: number) => (data.length === 1 ? width / 2 : pad + (i * (width - pad * 2)) / (data.length - 1))
  const y = (v: number | null) => height - pad - ((v ?? 0) / max) * (height - pad * 2)
  const points = data.map((d, i) => `${x(i)},${y(d.value)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${width} ${height + 18}`} role="img" aria-label="Biểu đồ đường" className="rp-chart-line">
      <line x1={pad} y1={height - pad} x2={width - pad} y2={height - pad} stroke="currentColor" strokeOpacity="0.2" />
      <polyline points={points} fill="none" stroke={CHART_COLORS[0]} strokeWidth="2" />
      {data.map((d, i) => (
        <g key={d.key}>
          <circle cx={x(i)} cy={y(d.value)} r="3.5" fill={CHART_COLORS[0]}>
            <title>{`${d.label}: ${formatNumber(d.value)}`}</title>
          </circle>
          <text x={x(i)} y={height + 10} textAnchor="middle" fontSize="8" fill="currentColor" fillOpacity="0.7">
            {d.label}
          </text>
        </g>
      ))}
    </svg>
  )
}

/** Biểu đồ cột ngang, tròn hoặc đường vẽ bằng HTML/SVG thuần (không thêm thư viện) cho preview của Studio. */
export function ChartView({ data, kind, title }: { data: GroupStat[]; kind: ChartKind; title?: string }) {
  return (
    <figure className="rp-chart">
      {title && <figcaption className="rp-chart-title">{title}</figcaption>}
      {data.length === 0 ? (
        <p className="rp-chart-empty">Chưa có dữ liệu</p>
      ) : kind === 'pie' ? (
        <Pie data={data} />
      ) : kind === 'line' ? (
        <Line data={data} />
      ) : (
        <Bars data={data} />
      )}
    </figure>
  )
}
