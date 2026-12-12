// [CodeFlow · frontend Studio]
// Tab Giao diện: chọn màu nhấn và độ bo góc cho app sinh ra.

import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import {
  isValidAccent,
  RADIUS_RANGE,
  resetTheme,
  setThemeAccent,
  setThemeRadius,
  THEME_PRESETS,
  themeCssVars,
  themeOf,
  updateProject,
  useSchemaStore,
} from '../../core/schema-store'
import { FieldError } from '../../shared/ui/FieldError'
import { useProjectFieldErrors } from '../projects/field-errors'
import { Button } from '../../shared/ui/Button'
import './ThemeTab.css'

export function ThemeTab() {
  const project = useSchemaStore((s) => s.project)
  const theme = themeOf(project)
  const serverError = useProjectFieldErrors()
  const [draft, setDraft] = useState<string | null>(null)
  const text = draft ?? theme.accent
  const accentError = draft !== null && !isValidAccent(draft)
    ? 'Dạng #rrggbb, ví dụ #2563eb'
    : serverError('theme.accent')
  const radiusError = serverError('theme.radius')

  function typeAccent(value: string) {
    const next = value.startsWith('#') ? value : `#${value}`
    setDraft(next)
    if (isValidAccent(next)) {
      updateProject((p) => setThemeAccent(p, next))
      setDraft(null)
    }
  }

  return (
    <div className="theme-tab">
      <section>
        <h2>Màu chủ đạo của app</h2>
        <p className="hint">Áp dụng cho nút, liên kết, ô đang chọn và viền khi focus trong app sinh ra.</p>
        <div className="theme-presets" role="group" aria-label="Bộ màu có sẵn">
          {THEME_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="theme-preset"
              aria-pressed={theme.accent === p.accent}
              onClick={() => {
                setDraft(null)
                updateProject((proj) => setThemeAccent(proj, p.accent))
              }}
            >
              <span className="theme-swatch" style={{ background: p.accent }} aria-hidden />
              {p.label}
            </button>
          ))}
        </div>
        <div className="theme-row">
          <label>
            Chọn màu
            <input
              type="color"
              aria-label="Chọn màu nhấn"
              value={theme.accent}
              onChange={(e) => {
                setDraft(null)
                updateProject((p) => setThemeAccent(p, e.target.value))
              }}
            />
          </label>
          <label>
            Mã màu
            <input
              aria-label="Mã màu nhấn"
              aria-invalid={Boolean(accentError)}
              value={text}
              aria-describedby={accentError ? 'theme-accent-error' : undefined}
              onChange={(e) => typeAccent(e.target.value)}
              onBlur={() => setDraft(null)}
            />
          </label>
          <FieldError className="theme-error" id="theme-accent-error" message={accentError} />
        </div>
      </section>

      <section>
        <h2>Bo góc</h2>
        <label className="theme-row">
          <input
            type="range"
            aria-label="Độ bo góc"
            aria-invalid={Boolean(radiusError)}
            aria-describedby={radiusError ? 'theme-radius-error' : undefined}
            min={RADIUS_RANGE.min}
            max={RADIUS_RANGE.max}
            value={theme.radius}
            onChange={(e) => updateProject((p) => setThemeRadius(p, Number(e.target.value)))}
          />
          <span>{theme.radius}px</span>
          <FieldError id="theme-radius-error" message={radiusError} />
        </label>
      </section>

      <section>
        <h2>Xem nhanh</h2>
        <div className="theme-sample" style={themeCssVars(theme)}>
          <a href="#xem-nhanh" onClick={(e) => e.preventDefault()}>
            Liên kết
          </a>
          <input aria-label="Ô nhập mẫu" placeholder="Ô nhập" readOnly />
          <button type="button" className="theme-sample-primary">
            Nút chính
          </button>
          <button type="button" className="theme-sample-secondary">
            Nút phụ
          </button>
          <div className="theme-sample-card">Thẻ</div>
        </div>
      </section>

      <Button type="button" onClick={() => updateProject(resetTheme)}>
        <RotateCcw size={15} aria-hidden /> Về mặc định
      </Button>
    </div>
  )
}
