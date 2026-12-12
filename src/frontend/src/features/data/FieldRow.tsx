// [CodeFlow · frontend Studio]
// Một dòng field trong bảng của tab Data: tên, kiểu, bắt buộc, duy nhất, mặc định, lựa chọn enum
// hoặc entity đích của ref.

import { useId, useState } from 'react'
import { ValidatedText } from '../../shared/ui/ValidatedText'
import { parseNumber } from '../../shared/validation'
import { useProjectFieldErrors } from '../projects/field-errors'
import { fieldDefaultError } from './validation'
import { FIELD_TYPES, type Field } from '@codeflow/schema'
import { IDENTIFIER_PATTERN, toIdentifier } from '../../core/schema-store'

interface FieldRowProps {
  field: Field
  errors: Record<string, string>
  /** Tiền tố đường dẫn lỗi, dạng `entities[0].fields[1]` */
  path: string
  /** Tên các entity có thể làm đích của field ref (kể cả entity chứa field này) */
  entityNames: string[]
  onChange: (patch: Partial<Field>) => void
  onRemove: () => void
}

function DefaultInput({ field, onChange, error }: Pick<FieldRowProps, 'field' | 'onChange'> & { error?: string }) {
  const label = `Mặc định của ${field.name}`
  const id = useId()
  const accessibility = { 'aria-label': label, 'aria-invalid': Boolean(error), 'aria-describedby': error ? id : undefined }
  const set = (value: Field['default']) => {
    if (!fieldDefaultError(field.type, value, field.options)) onChange({ default: value })
  }
  const errorMessage = error && <span className="data-error" id={id} role="alert">{error}</span>

  if (field.type === 'boolean' || field.type === 'enum') {
    const isBoolean = field.type === 'boolean'
    const options = isBoolean ? ['true', 'false'] : (field.options ?? []).filter(Boolean)
    const invalidDefault = fieldDefaultError(field.type, field.default, field.options)
    // Giữ lựa chọn cũ nhìn thấy được để người dùng có thể chọn bỏ mặc định.
    const invalidValue = '\u0000'
    const current = invalidDefault ? invalidValue : field.default === undefined ? '' : String(field.default)
    return (
      <>
        <select
          {...accessibility}
          className="ui-select"
          value={current}
          onChange={(e) => {
            const value = e.target.value
            set(value === '' ? undefined : isBoolean ? value === 'true' : value)
          }}
        >
          <option value="">(không)</option>
          {invalidDefault && <option value={invalidValue} disabled>Mặc định cũ không hợp lệ</option>}
          {options.map((option, i) => (
            <option key={`${i}:${option}`} value={option}>
              {option}
            </option>
          ))}
        </select>
        {errorMessage}
      </>
    )
  }
  const numeric = field.type === 'number'
  const fromText = (value: string) => value === '' ? undefined : numeric ? parseNumber(value) : value
  return (
    <ValidatedText
      aria-label={label}
      className="ui-input"
      inputMode={numeric ? 'decimal' : undefined}
      placeholder={field.type === 'date' ? 'YYYY-MM-DD' : undefined}
      value={typeof field.default === 'string' || typeof field.default === 'number' ? String(field.default) : ''}
      validate={(value) => fieldDefaultError(field.type, fromText(value), field.options)}
      onValid={(value) => set(fromText(value))}
      error={error}
    />
  )
}

function EnumOptions({ field, error, onChange }: Pick<FieldRowProps, 'field' | 'onChange'> & { error?: string }) {
  const id = useId()
  const [draft, setDraft] = useState<string>()
  return (
    <>
      <input
        aria-label={`Lựa chọn của ${field.name}`}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? id : undefined}
        className="ui-input"
        placeholder="A, B, C"
        value={draft ?? (field.options ?? []).join(', ')}
        onBlur={() => setDraft(undefined)}
        onChange={(e) => {
          const value = e.target.value
          setDraft(value)
          onChange({ options: value === '' ? [] : value.split(',').map((option) => option.trim()) })
        }}
      />
      {error && <div className="data-error" id={id} role="alert">{error}</div>}
    </>
  )
}

export function FieldRow({ field, errors, path, entityNames, onChange, onRemove }: FieldRowProps) {
  /** Rời ô tên mà còn dấu hay ký tự lạ thì tự đổi thành tên hợp lệ ("giá bán" thành giaBan). */
  function handleBlur() {
    if (IDENTIFIER_PATTERN.test(field.name)) return
    const normalized = toIdentifier(field.name)
    if (normalized) onChange({ name: normalized })
  }

  const id = useId()
  const serverError = useProjectFieldErrors()
  const issue = (name: string) => errors[`${path}.${name}`] ?? serverError(`${path}.${name}`)
  const nameError = issue('name')
  const optionsError = issue('options') ?? Object.entries(errors).find(([key]) => key.startsWith(`${path}.options[`))?.[1]
  const defaultError = issue('default')
  const entityError = issue('entity')
  const requiredError = issue('required')
  const typeError = issue('type')
  const uniqueError = issue('unique')
  const isRef = field.type === 'ref'

  return (
    <tr>
      <td>
        <input
          aria-label="Tên field"
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? `${id}-name` : undefined}
          className="ui-input"
          value={field.name}
          onChange={(e) => onChange({ name: e.target.value })}
          onBlur={handleBlur}
        />
        {nameError && <div className="data-error" id={`${id}-name`} role="alert">{nameError}</div>}
      </td>
      <td>
        <select
          aria-label={`Kiểu của ${field.name}`}
          aria-invalid={Boolean(typeError)}
          aria-describedby={typeError ? `${id}-type` : undefined}
          className="ui-select"
          value={field.type}
          onChange={(e) => {
            const type = e.target.value as Field['type']
            if (FIELD_TYPES.includes(type)) onChange({ type, ...(type === 'boolean' ? { unique: undefined } : {}) })
          }}
        >
          {FIELD_TYPES.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
        {typeError && <div className="data-error" id={`${id}-type`} role="alert">{typeError}</div>}
      </td>
      <td>
        <input
          type="checkbox"
          aria-label={`Bắt buộc: ${field.name}`}
          aria-invalid={Boolean(requiredError)}
          aria-describedby={requiredError ? `${id}-required` : undefined}
          checked={field.required ?? false}
          onChange={(e) => onChange({ required: e.target.checked })}
        />
        {requiredError && <div className="data-error" id={`${id}-required`} role="alert">{requiredError}</div>}
      </td>
      <td>
        <input
          type="checkbox"
          aria-label={`Duy nhất: ${field.name}`}
          aria-invalid={Boolean(uniqueError)}
          aria-describedby={uniqueError ? `${id}-unique` : undefined}
          checked={field.unique ?? false}
          disabled={isRef || field.type === 'boolean'}
          onChange={(e) => onChange({ unique: e.target.checked })}
        />
        {uniqueError && <div className="data-error" id={`${id}-unique`} role="alert">{uniqueError}</div>}
      </td>
      <td>
        {!isRef && <DefaultInput key={field.type} field={field} onChange={onChange} error={defaultError} />}
      </td>
      <td>
        {isRef && (
          <>
            <select
              aria-label={`Entity đích của ${field.name}`}
              aria-invalid={Boolean(entityError)}
              aria-describedby={entityError ? `${id}-entity` : undefined}
              className="ui-select"
              value={field.entity ?? ''}
              onChange={(e) => onChange({ entity: e.target.value === '' ? undefined : e.target.value })}
            >
              <option value="">(chọn entity)</option>
              {entityNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            {entityError && <div className="data-error" id={`${id}-entity`} role="alert">{entityError}</div>}
          </>
        )}
        {field.type === 'enum' && <EnumOptions field={field} onChange={onChange} error={optionsError} />}
      </td>
      <td>
        <button type="button" className="ui-button ui-button--secondary" aria-label={`Xóa field ${field.name}`} onClick={onRemove}>
          Xóa
        </button>
      </td>
    </tr>
  )
}
