// [CodeFlow · frontend Studio]
// Tab Bảo mật: bật, tắt CORS, giới hạn request, khóa đăng nhập, header bảo mật; thời hạn token của
// app sinh ra.

import { useState, type ReactNode } from 'react'
import { Plus, RotateCcw, X } from 'lucide-react'
import {
  ACCESS_TTL_OPTIONS,
  addCorsOrigin,
  MIDDLEWARE_RANGES,
  middlewareIssues,
  middlewareOf,
  originError,
  patchMiddleware,
  REFRESH_TTL_OPTIONS,
  removeCorsOrigin,
  resetMiddleware,
  setMiddlewareNumber,
  updateProject,
  useSchemaStore,
  type MiddlewareKey,
  type RangeKey,
} from '../../core/schema-store'
import { numberError, parseNumber } from '../../shared/validation'
import { FieldError } from '../../shared/ui/FieldError'
import { ValidatedText } from '../../shared/ui/ValidatedText'
import { useProjectFieldErrors } from '../projects/field-errors'
import { Button } from '../../shared/ui/Button'
import './SecurityTab.css'

function Block({
  title,
  description,
  enabled,
  onToggle,
  children,
}: {
  title: string
  description: string
  enabled: boolean
  onToggle: (enabled: boolean) => void
  children?: ReactNode
}) {
  return (
    <section className="sec-block" data-enabled={enabled}>
      <label className="sec-head">
        <input type="checkbox" aria-label={title} checked={enabled} onChange={(e) => onToggle(e.target.checked)} />
        <span>
          <strong>{title}</strong>
          <small>{description}</small>
        </span>
      </label>
      {enabled && children && <div className="sec-body">{children}</div>}
    </section>
  )
}

function NumberField({
  label,
  group,
  field,
  value,
  unit,
}: {
  label: string
  group: MiddlewareKey
  field: RangeKey
  value: number
  unit: string
}) {
  const serverError = useProjectFieldErrors()
  const { min, max } = MIDDLEWARE_RANGES[field]
  return (
    <label className="sec-field">
      {label}
      <span>
        <ValidatedText
          inputMode="numeric"
          aria-label={label}
          value={String(value)}
          error={serverError(`middleware.${group}.${field}`)}
          validate={(text) => numberError(parseNumber(text), min, max)}
          onValid={(text) => updateProject((p) => setMiddlewareNumber(p, group, field, parseNumber(text)))}
        />
        {unit}
      </span>
      <small>
        {min} – {max}
      </small>
    </label>
  )
}

function TtlSelect({ label, value, options, onChange }: { label: string; value: string; options: readonly string[]; onChange: (v: string) => void }) {
  const all = options.includes(value) ? options : [value, ...options]
  return (
    <label className="sec-field">
      {label}
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {all.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  )
}

function CorsOrigins() {
  const project = useSchemaStore((s) => s.project)
  const serverError = useProjectFieldErrors()
  const { origins } = middlewareOf(project).cors
  const [value, setValue] = useState('')
  const error = originError(project, value.trim())
  const message = value && error ? error : serverError('middleware.cors.origins')

  function add() {
    if (originError(project, value.trim()) !== null) return
    updateProject((p) => addCorsOrigin(p, value.trim()))
    setValue('')
  }

  return (
    <div className="sec-origins">
      <ul>
        {origins.map((origin) => (
          <li key={origin}>
            <code>{origin}</code>
            <button type="button" aria-label={`Xóa ${origin}`} onClick={() => updateProject((p) => removeCorsOrigin(p, origin))}>
              <X size={14} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <div className="sec-add">
        <input
          aria-label="Origin mới"
          placeholder="https://app.example.com"
          value={value}
          aria-invalid={Boolean(message)}
          aria-describedby={message ? 'cors-origin-error' : undefined}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <Button type="button" onClick={add} disabled={Boolean(error)}>
          <Plus size={15} aria-hidden /> Thêm
        </Button>
      </div>
      <FieldError id="cors-origin-error" message={message} />
    </div>
  )
}

export function SecurityTab() {
  const project = useSchemaStore((s) => s.project)
  const m = middlewareOf(project)
  const issues = middlewareIssues(project)

  return (
    <div className="security-tab">
      <p className="hint">
        Chọn middleware cho app sinh ra. Các giá trị số và thời hạn token vẫn chỉnh lại được trong file <code>.env</code> của app.
      </p>
      {issues.map((issue) => (
        <p key={issue} className="sec-error" role="alert">
          {issue}
        </p>
      ))}

      <Block
        title="Ghi log request"
        description="Gán X-Request-Id và ghi mỗi request kèm thời gian xử lý."
        enabled={m.logger.enabled}
        onToggle={(enabled) => updateProject((p) => patchMiddleware(p, 'logger', { enabled }))}
      />

      <Block
        title="Giới hạn số request"
        description="Chặn một IP gửi quá nhiều request mỗi phút (trả 429). Đăng nhập, đăng ký và làm mới token có giới hạn riêng chặt hơn."
        enabled={m.rateLimit.enabled}
        onToggle={(enabled) => updateProject((p) => patchMiddleware(p, 'rateLimit', { enabled }))}
      >
        <NumberField label="Giới hạn chung" group="rateLimit" field="perMinute" value={m.rateLimit.perMinute} unit="request/phút" />
        <NumberField label="Giới hạn đăng nhập" group="rateLimit" field="loginPerMinute" value={m.rateLimit.loginPerMinute} unit="request/phút" />
      </Block>

      <Block
        title="Khóa tạm khi đăng nhập sai"
        description="Sai mật khẩu liên tiếp thì khóa tạm cặp email và IP đó, kể cả khi nhập đúng ở lần sau. Chống dò mật khẩu."
        enabled={m.loginLockout.enabled}
        onToggle={(enabled) => updateProject((p) => patchMiddleware(p, 'loginLockout', { enabled }))}
      >
        <NumberField label="Số lần sai tối đa" group="loginLockout" field="maxAttempts" value={m.loginLockout.maxAttempts} unit="lần" />
        <NumberField label="Thời gian khóa" group="loginLockout" field="lockMinutes" value={m.loginLockout.lockMinutes} unit="phút" />
      </Block>

      <Block
        title="Header bảo mật"
        description="Thêm X-Content-Type-Options, X-Frame-Options, Referrer-Policy và Cache-Control: no-store cho mọi phản hồi API."
        enabled={m.securityHeaders.enabled}
        onToggle={(enabled) => updateProject((p) => patchMiddleware(p, 'securityHeaders', { enabled }))}
      />

      <Block
        title="CORS"
        description="Chỉ bật khi frontend chạy ở tên miền khác với API (ví dụ host riêng). Mặc định tắt vì frontend và API cùng origin qua nginx."
        enabled={m.cors.enabled}
        onToggle={(enabled) => updateProject((p) => patchMiddleware(p, 'cors', { enabled }))}
      >
        <CorsOrigins />
      </Block>

      <section className="sec-block" data-enabled>
        <div className="sec-head">
          <span>
            <strong>Phiên đăng nhập</strong>
            <small>Thời hạn token của app sinh ra.</small>
          </span>
        </div>
        <div className="sec-body">
          <TtlSelect
            label="Access token sống"
            value={m.session.accessTtl}
            options={ACCESS_TTL_OPTIONS}
            onChange={(accessTtl) => updateProject((p) => patchMiddleware(p, 'session', { accessTtl }))}
          />
          <TtlSelect
            label="Refresh token sống"
            value={m.session.refreshTtl}
            options={REFRESH_TTL_OPTIONS}
            onChange={(refreshTtl) => updateProject((p) => patchMiddleware(p, 'session', { refreshTtl }))}
          />
        </div>
      </section>

      <p className="hint">
        Luôn bật, không tắt được: xác thực JWT, phân quyền theo role, kiểm tra dữ liệu vào, xử lý lỗi thống nhất.
      </p>

      <Button type="button" onClick={() => updateProject(resetMiddleware)}>
        <RotateCcw size={15} aria-hidden /> Về mặc định
      </Button>
    </div>
  )
}
