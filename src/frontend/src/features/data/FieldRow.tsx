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

function DefaultInput({ field, onChange }: Pick<FieldRowProps, 'field' | 'onChange'>) {
  const label = `Mặc định của ${field.name}`
  const set = (value: Field['default']) => onChange({ default: value })

  if (field.type === 'boolean') {
    return (
      <select
        aria-label={label}
        className="ui-select"
        value={field.default === undefined ? '' : String(field.default)}
        onChange={(e) => set(e.target.value === '' ? undefined : e.target.value === 'true')}
      >
        <option value="">(không)</option>
        <option value="true">true</option>
        <option value="false">false</option>
      </select>
    )
  }
  if (field.type === 'enum') {
    return (
      <select
        aria-label={label}
        className="ui-select"
        value={typeof field.default === 'string' ? field.default : ''}
        onChange={(e) => set(e.target.value === '' ? undefined : e.target.value)}
      >
        <option value="">(không)</option>
        {(field.options ?? []).map((option, i) => (
          <option key={`${i}:${option}`} value={option}>
            {option}
          </option>
        ))}
      </select>
    )
  }
  if (field.type === 'number') {
    return (
      <input
        aria-label={label}
        className="ui-input"
        type="number"
        value={typeof field.default === 'number' ? field.default : ''}
        onChange={(e) => set(e.target.value === '' ? undefined : Number(e.target.value))}
      />
    )
  }
  return (
    <input
      aria-label={label}
      className="ui-input"
      type="text"
      placeholder={field.type === 'date' ? 'YYYY-MM-DD' : undefined}
      value={typeof field.default === 'string' ? field.default : ''}
      onChange={(e) => set(e.target.value === '' ? undefined : e.target.value)}
    />
  )
}

export function FieldRow({ field, errors, path, entityNames, onChange, onRemove }: FieldRowProps) {
  /** Rời ô tên mà còn dấu hay ký tự lạ thì tự đổi thành tên hợp lệ ("giá bán" thành giaBan). */
  function handleBlur() {
    if (IDENTIFIER_PATTERN.test(field.name)) return
    const normalized = toIdentifier(field.name)
    if (normalized) onChange({ name: normalized })
  }

  const nameError = errors[`${path}.name`]
  const optionsError = errors[`${path}.options`] ?? Object.entries(errors).find(([key]) => key.startsWith(`${path}.options[`))?.[1]
  const defaultError = errors[`${path}.default`]
  const entityError = errors[`${path}.entity`]
  const requiredError = errors[`${path}.required`]
  const isRef = field.type === 'ref'

  return (
    <tr>
      <td>
        <input
          aria-label="Tên field"
          aria-invalid={nameError ? true : undefined}
          className="ui-input"
          value={field.name}
          onChange={(e) => onChange({ name: e.target.value })}
          onBlur={handleBlur}
        />
        {nameError && <div className="data-error">{nameError}</div>}
      </td>
      <td>
        <select
          aria-label={`Kiểu của ${field.name}`}
          className="ui-select"
          value={field.type}
          onChange={(e) => onChange({ type: e.target.value as Field['type'] })}
        >
          {FIELD_TYPES.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
      </td>
      <td>
        <input
          type="checkbox"
          aria-label={`Bắt buộc: ${field.name}`}
          checked={field.required ?? false}
          onChange={(e) => onChange({ required: e.target.checked })}
        />
        {requiredError && <div className="data-error">{requiredError}</div>}
      </td>
      <td>
        <input
          type="checkbox"
          aria-label={`Duy nhất: ${field.name}`}
          checked={field.unique ?? false}
          disabled={isRef}
          onChange={(e) => onChange({ unique: e.target.checked })}
        />
      </td>
      <td>
        {!isRef && <DefaultInput field={field} onChange={onChange} />}
        {defaultError && <div className="data-error">{defaultError}</div>}
      </td>
      <td>
        {isRef && (
          <>
            <select
              aria-label={`Entity đích của ${field.name}`}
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
            {entityError && <div className="data-error">{entityError}</div>}
          </>
        )}
        {field.type === 'enum' && (
          <>
            <input
              aria-label={`Lựa chọn của ${field.name}`}
              className="ui-input"
              placeholder="A, B, C"
              value={(field.options ?? []).join(', ')}
              onChange={(e) => onChange({ options: e.target.value === '' ? [] : e.target.value.split(',').map((o) => o.trim()) })}
            />
            {optionsError && <div className="data-error">{optionsError}</div>}
          </>
        )}
      </td>
      <td>
        <button type="button" className="ui-button ui-button--secondary" aria-label={`Xóa field ${field.name}`} onClick={onRemove}>
          Xóa
        </button>
      </td>
    </tr>
  )
}
