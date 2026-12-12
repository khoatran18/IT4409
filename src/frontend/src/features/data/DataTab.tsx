// [CodeFlow · frontend Studio]
// Tab Data: khai báo entity, field (kiểu, bắt buộc, duy nhất, mặc định), ownerOnly, displayField,
// chọn loại DB của app sinh ra.

import { DATABASES, entitySchema, type Database, type Entity } from '@codeflow/schema'
import { Plus, Trash2 } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import {
  addEntity,
  addField,
  findEntityReferences,
  removeEntity,
  removeField,
  renameEntity,
  setDatabase,
  setDisplayField,
  setOwnerOnly,
  toIdentifier,
  updateField,
  updateProject,
  useSchemaStore,
} from '../../core/schema-store'
import { isSafeKey, LIMITS } from '../../shared/validation'
import { Button } from '../../shared/ui/Button'
import { useProjectFieldErrors } from '../projects/field-errors'
import { EntityHooks } from './EntityHooks'
import { FieldRow } from './FieldRow'
import { validateEntities, RESERVED_ENTITY_NAMES } from './validation'
import './DataTab.css'

function entityNameError(value: string, taken: string[]): string | null {
  if (value.length > LIMITS.identifier) return `Tên entity tối đa ${LIMITS.identifier} ký tự`
  if (value === '') return 'Tên entity không được để trống'
  const parsed = entitySchema.shape.name.safeParse(value)
  if (!parsed.success) return parsed.error.issues[0].message
  if (RESERVED_ENTITY_NAMES.some((name) => name.toLowerCase() === value.toLowerCase()) || !isSafeKey(value)) return `Tên entity "${value}" đã dành riêng cho hệ thống`
  if (taken.some((name) => name.toLowerCase() === value.toLowerCase())) return `Entity "${value}" bị trùng`
  return null
}

/**
 * Tên entity chỉ nhận chữ không dấu. Người dùng gõ tiếng Việt thì khi rời ô, tên tự đổi thành dạng hợp lệ
 * ("Sản phẩm" thành SanPham). Tên gõ dở chỉ được ghi vào schema khi hợp lệ và không trùng,
 * nên các thao tác theo tên luôn rõ ràng.
 */
function EntityNameInput({ entity, taken, serverError }: { entity: Entity; taken: string[]; serverError?: string }) {
  const id = useId()
  const [draft, setDraft] = useState(entity.name)
  const error = entityNameError(draft, taken) ?? serverError

  function commit(value: string) {
    setDraft(value)
    if (value !== entity.name && !entityNameError(value, taken)) {
      updateProject((p) => renameEntity(p, entity.name, value))
    }
  }

  function handleBlur() {
    if (!entityNameError(draft, taken)) return
    const normalized = toIdentifier(draft)
    if (normalized && normalized !== draft && !entityNameError(normalized, taken)) commit(normalized)
    else setDraft(entity.name)
  }

  return (
    <div>
      <label className="data-field">
        <span>Tên entity (chữ không dấu; có dấu sẽ tự đổi khi rời ô)</span>
        <input
          className="ui-input"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? id : undefined}
          value={draft}
          onChange={(e) => commit(e.target.value)}
          onBlur={handleBlur}
        />
      </label>
      {error && <div className="data-error" id={id} role="alert">{error}</div>}
    </div>
  )
}

export function DataTab({ showIssueList = true }: { showIssueList?: boolean }) {
  const serverError = useProjectFieldErrors()
  const project = useSchemaStore((s) => s.project)
  const [selected, setSelected] = useState(0)
  // đổi khi xóa entity để ô tên không giữ bản nháp của entity cũ
  const [revision, setRevision] = useState(0)
  const entityIndex = Math.min(selected, project.entities.length - 1)
  const entity: Entity | undefined = project.entities[entityIndex]

  const issues = useMemo(() => validateEntities(project), [project])
  const errors = useMemo(() => {
    const map: Record<string, string> = {}
    for (const issue of issues) map[issue.path] ??= issue.message
    return map
  }, [issues])
  const displayPath = `entities[${entityIndex}].displayField`
  const displayError = errors[displayPath] ?? serverError(displayPath)

  function handleAdd() {
    updateProject((p) => addEntity(p).project)
    setSelected(useSchemaStore.getState().project.entities.length - 1)
  }

  const references = entity ? findEntityReferences(project, entity.name) : []

  function handleRemove(name: string) {
    if (!window.confirm(`Xóa entity ${name}? Các component đang dùng nó sẽ bị gỡ liên kết.`)) return
    updateProject((p) => removeEntity(p, name))
    setSelected(0)
    setRevision((r) => r + 1)
  }

  return (
    <div className="data-tab">
      <section className="data-settings">
        <label className="data-field">
          <span>Database của ứng dụng</span>
          <select
            className="ui-select"
            value={project.meta.database}
            onChange={(e) => updateProject((p) => setDatabase(p, e.target.value as Database))}
          >
            {DATABASES.map((db) => (
              <option key={db} value={db}>
                {db}
              </option>
            ))}
          </select>
        </label>
      </section>

      <div className="data-layout">
        <aside className="data-entities">
          <h2>Entity</h2>
          <ul>
            {project.entities.map((e, i) => (
              <li key={i}>
                <button type="button" className={i === entityIndex ? 'active' : undefined} onClick={() => setSelected(i)}>
                  {e.name || '(chưa đặt tên)'}
                </button>
              </li>
            ))}
          </ul>
          {project.entities.length === 0 && <p className="hint">Chưa có entity nào.</p>}
          <Button variant="secondary" onClick={handleAdd} icon={Plus}>
            Thêm entity
          </Button>
        </aside>

        {entity && (
          <section className="data-editor" key={`${revision}:${entityIndex}`}>
            <EntityNameInput entity={entity} serverError={serverError(`entities[${entityIndex}].name`)} taken={project.entities.filter((e) => e !== entity).map((e) => e.name)} />
            <label className="data-check">
              <input
                type="checkbox"
                checked={entity.ownerOnly}
                onChange={(e) => updateProject((p) => setOwnerOnly(p, entity.name, e.target.checked))}
              />
              Chỉ chủ sở hữu được xem/sửa (ownerOnly)
            </label>

            <label className="data-field">
              <span>Field làm nhãn khi được tham chiếu (displayField)</span>
              <select
                className="ui-select"
                aria-label="displayField"
                aria-invalid={Boolean(displayError)}
                aria-describedby={displayError ? 'display-field-error' : undefined}
                value={entity.displayField ?? ''}
                onChange={(e) => updateProject((p) => setDisplayField(p, entity.name, e.target.value || undefined))}
              >
                <option value="">(tự động: field chữ đầu tiên)</option>
                {entity.fields
                  .filter((f) => f.type !== 'ref')
                  .map((f) => (
                    <option key={f.name} value={f.name}>
                      {f.name}
                    </option>
                  ))}
              </select>
            </label>
            {displayError && (
              <div className="data-error" id="display-field-error" role="alert">{displayError}</div>
            )}

            <h2>Field</h2>
            {entity.fields.length > 0 && (
              <table className="data-fields">
                <thead>
                  <tr>
                    <th>Tên</th>
                    <th>Kiểu</th>
                    <th>Bắt buộc</th>
                    <th>Duy nhất</th>
                    <th>Mặc định</th>
                    <th>Lựa chọn / Entity đích</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {entity.fields.map((field, j) => (
                    <FieldRow
                      key={j}
                      field={field}
                      errors={errors}
                      path={`entities[${entityIndex}].fields[${j}]`}
                      entityNames={project.entities.map((e) => e.name)}
                      onChange={(patch) => updateProject((p) => updateField(p, entity.name, j, patch))}
                      onRemove={() => updateProject((p) => removeField(p, entity.name, j))}
                    />
                  ))}
                </tbody>
              </table>
            )}
            <div className="data-actions">
              <Button variant="secondary" onClick={() => updateProject((p) => addField(p, entity.name))} icon={Plus}>
                Thêm field
              </Button>
              <Button variant="secondary" disabled={references.length > 0} onClick={() => handleRemove(entity.name)} icon={Trash2}>
                Xóa entity
              </Button>
            </div>
            {references.length > 0 && (
              <div className="data-error">
                Không thể xóa: {references.map((r) => `${r.entity}.${r.field}`).join(', ')} đang tham chiếu tới {entity.name}. Xóa field đó trước.
              </div>
            )}
            <EntityHooks entity={entity} />
          </section>
        )}
      </div>

      {showIssueList && issues.length > 0 && (
        <section className="data-issues" aria-label="Lỗi dữ liệu">
          <h2>Cần sửa ({issues.length})</h2>
          <ul>
            {issues.map((issue) => (
              <li key={`${issue.path}:${issue.message}`}>
                <code>{issue.path}</code> {issue.message}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
