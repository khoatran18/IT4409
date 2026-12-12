// [CodeFlow · frontend Studio]
// Ô nhập cho một prop theo kiểu (chữ, số, chọn, danh sách field...), có kiểm tra khi gõ và chú
// thích.

import { COMPONENT_PROP_RULES, validateComponentProps, type Entity } from '@codeflow/schema'
import type { HTMLAttributes } from 'react'
import type { PropDef } from '../../../core/registry'
import { propError } from '../../../core/registry/prop-validation'
import { FieldError } from '../../../shared/ui/FieldError'
import { ValidatedText } from '../../../shared/ui/ValidatedText'
import { LIMITS, parseNumber } from '../../../shared/validation'
import { fieldChoices } from './field-choices'

export interface FieldProps {
  name: string
  componentType?: string
  def: PropDef
  value: unknown
  entities: Entity[]
  /** Entity đang chọn ở prop entityRef của cùng component, dùng cho fieldList */
  entity: Entity | undefined
  invalid: boolean
  validate?: (value: unknown) => string | undefined
  error?: string
  /** Route gợi ý cho prop kiểu route: trang của project và trang entity */
  routes?: string[]
  onChange: (value: unknown) => void
}

function listOf(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : []
}

function CheckList({ choices, value, onChange, ...group }: Omit<HTMLAttributes<HTMLDivElement>, 'onChange'> & { choices: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div role="group" className="prop-checks" {...group}>
      {choices.map((choice) => (
        <label key={choice}>
          <input
            type="checkbox"
            checked={value.includes(choice)}
            onChange={(e) => onChange(e.target.checked ? [...value, choice] : value.filter((v) => v !== choice))}
          />
          {choice}
        </label>
      ))}
    </div>
  )
}

export function PropControl({ name, componentType, def, value, entities, entity, routes = [], invalid, validate, error, onChange }: FieldProps) {
  const check = (next: unknown) => componentType
    ? validateComponentProps(componentType, { [name]: next }, LIMITS)[0]?.message
    : propError(def, next) ?? validate?.(next)
  const change = (next: unknown) => { if (!check(next)) onChange(next) }
  const rule = componentType ? COMPONENT_PROP_RULES[componentType]?.[name] : undefined
  const message = check(value) ?? error ?? (invalid ? 'bắt buộc' : undefined)
  const id = `prop-${name}`
  const accessibility = { id, 'aria-invalid': Boolean(message), 'aria-describedby': message ? `${id}-error` : undefined }
  return <>
    {control()}
    {def.type !== 'string' && def.type !== 'number' && !(def.type === 'stringList' && !def.choices) &&
      <FieldError id={`${id}-error`} message={message} className="prop-error" />}
  </>

  function control() {
    switch (def.type) {
      case 'string':
        return (
          <ValidatedText
            id={id}
            type="text"
            validate={check}
            error={message}
            value={typeof value === 'string' ? value : ''}
            placeholder={def.default ?? ''}
            onValid={change}
          />
        )
      case 'number':
        return (
          <ValidatedText
            id={id}
            inputMode={rule?.type === 'number' && !rule.integer ? 'decimal' : 'numeric'}
            value={typeof value === 'number' ? String(value) : ''}
            placeholder={def.default === undefined ? '' : String(def.default)}
            validate={(text) => check(text === '' ? undefined : parseNumber(text))}
            error={message}
            onValid={(text) => change(text === '' ? undefined : parseNumber(text))}
          />
        )
      case 'boolean':
        return (
          <input {...accessibility} type="checkbox" checked={Boolean(value ?? def.default)} onChange={(e) => change(e.target.checked)} />
        )
      case 'enum':
        return (
          <select {...accessibility} value={String(value ?? def.default ?? '')} onChange={(e) => change(e.target.value || undefined)}>
            {def.default === undefined && <option value="">-- chọn --</option>}
            {def.options.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        )
      case 'entityRef':
        return (
          <select {...accessibility} value={String(value ?? '')} onChange={(e) => change(e.target.value || undefined)}>
            <option value="">-- chọn entity --</option>
            {entities.map((e) => <option key={e.name} value={e.name}>{e.name}</option>)}
          </select>
        )
      case 'route':
        return (
          <select {...accessibility} value={String(value ?? '')} onChange={(e) => change(e.target.value || undefined)}>
            <option value="">-- chọn trang --</option>
            {typeof value === 'string' && value && !routes.includes(value) && <option value={value}>{value}</option>}
            {routes.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        )
      case 'fieldList':
        return entity ? (
          <CheckList {...accessibility} aria-label={name} choices={fieldChoices(entity, false, def.includeSystem)} value={listOf(value)} onChange={change} />
        ) : (
          <span className="hint">Chọn entity trước</span>
        )
      case 'field':
        return entity ? (
          <select {...accessibility} value={String(value ?? '')} onChange={(e) => change(e.target.value || undefined)}>
            <option value="">-- chọn field --</option>
            {fieldChoices(entity, def.numeric, def.includeSystem, def.kinds).map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        ) : (
          <span className="hint">Chọn entity trước</span>
        )
      case 'stringList': {
        const current = listOf(value ?? def.default)
        return def.choices ? (
          <CheckList {...accessibility} aria-label={name} choices={def.choices} value={current} onChange={change} />
        ) : (
          <ValidatedText
            id={id}
            multiline
            validate={(text) => check(text === '' ? undefined : text.split('\n'))}
            error={message}
            rows={3}
            placeholder="Mỗi dòng một giá trị"
            value={listOf(value).join('\n')}
            onValid={(text) => change(text === '' ? undefined : text.split('\n'))}
          />
        )
      }
    }
  }
}
