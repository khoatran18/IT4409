// [CodeFlow · frontend Studio]
// Tab Roles: cho phép tự đăng ký, danh sách role và thứ bậc, bảng quyền CRUD theo entity, cờ
// ownerOnly.

import { useId, useState } from 'react'
import { Plus } from 'lucide-react'
import {
  addRole,
  effectivePermissions,
  FIXED_ROLES,
  moveRole,
  orderedRoles,
  PERMISSION_ACTIONS,
  removeRole,
  renameRole,
  roleNameError,
  setAllowSelfRegister,
  setOwnerOnly,
  setPermission,
  setPermissions,
  updateProject,
  useSchemaStore,
  type PermissionAction,
} from '../../core/schema-store'
import { useProjectFieldErrors } from '../projects/field-errors'
import { Button } from '../../shared/ui/Button'
import './RolesTab.css'

const ALL = 'CRUD'
const NONE = ''
const ACTION_NAMES: Record<PermissionAction, string> = { C: 'Tạo', R: 'Đọc', U: 'Sửa', D: 'Xóa' }

/** Tên gõ dở chỉ được ghi vào schema khi hợp lệ và không trùng. */
function RoleNameInput({ role }: { role: string }) {
  const project = useSchemaStore((s) => s.project)
  const errorId = useId()
  const [draft, setDraft] = useState(role)
  const serverError = useProjectFieldErrors()
  const error = roleNameError(project, draft, role) ?? serverError(`roles[${project.roles.indexOf(role)}]`)

  function commit() {
    if (!roleNameError(project, draft, role) && draft !== role) updateProject((p) => renameRole(p, role, draft))
    setDraft(role)
  }

  return (
    <div>
      <input
        className="ui-input"
        aria-label={`Tên role ${role}`}
        aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') commit() }}
      />
      {error && <div className="roles-error" id={errorId} role="alert">{error}</div>}
    </div>
  )
}

function RoleList({ roles }: { roles: string[] }) {
  const customCount = roles.length - FIXED_ROLES.length
  return (
    <ol className="roles-list">
      {roles.map((role, i) => {
        const fixed = (FIXED_ROLES as readonly string[]).includes(role)
        return (
          <li key={role}>
            {fixed ? <strong>{role}</strong> : <RoleNameInput key={role} role={role} />}
            <span className="hint">
              {role === 'admin' ? 'cao nhất, luôn đủ quyền' : role === 'user' ? 'thấp nhất, role của người tự đăng ký' : ''}
            </span>
            {!fixed && (
              <span className="roles-actions">
                <Button variant="secondary" aria-label={`Nâng ${role}`} disabled={i === 1} onClick={() => updateProject((p) => moveRole(p, role, -1))}>
                  Lên
                </Button>
                <Button
                  variant="secondary"
                  aria-label={`Hạ ${role}`}
                  disabled={i === customCount}
                  onClick={() => updateProject((p) => moveRole(p, role, 1))}
                >
                  Xuống
                </Button>
                <Button variant="secondary" aria-label={`Xóa role ${role}`} onClick={() => updateProject((p) => removeRole(p, role))}>
                  Xóa
                </Button>
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}

function AddRoleForm() {
  const project = useSchemaStore((s) => s.project)
  const errorId = useId()
  const [name, setName] = useState('')
  const error = name === '' ? null : roleNameError(project, name)

  function handleAdd() {
    if (name === '' || error) return
    updateProject((p) => addRole(p, name))
    setName('')
  }

  return (
    <div className="roles-add">
      <label className="roles-field">
        <span>Role mới</span>
        <input
          className="ui-input"
          aria-label="Tên role mới"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          value={name}
          placeholder="staff"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
        />
      </label>
      <Button variant="secondary" disabled={name === '' || error !== null} onClick={handleAdd} icon={Plus}>
        Thêm role
      </Button>
      {error && <div className="roles-error" id={errorId} role="alert">{error}</div>}
    </div>
  )
}

export function RolesTab() {
  const project = useSchemaStore((s) => s.project)
  const roles = orderedRoles(project)
  const editable = roles.filter((r) => r !== 'admin')

  const setMany = (cells: Array<[string, string]>, permissions: string) =>
    updateProject((p) => cells.reduce((acc, [entity, role]) => setPermissions(acc, entity, role, permissions), p))

  return (
    <div className="roles-tab">
      <section>
        <h2>Đăng ký</h2>
        <label className="roles-check">
          <input
            type="checkbox"
            checked={project.auth.allowSelfRegister}
            onChange={(e) => updateProject((p) => setAllowSelfRegister(p, e.target.checked))}
          />
          Cho phép ai cũng tự đăng ký (nhận role user)
        </label>
      </section>

      <section>
        <h2>Role (thứ bậc từ cao xuống thấp)</h2>
        <p className="hint">Không thể gán role cao hơn hoặc bằng role của mình. admin và user luôn có, không xóa được.</p>
        <RoleList roles={roles} />
        <AddRoleForm />
      </section>

      <section>
        <h2>Quyền theo entity</h2>
        {project.entities.length === 0 ? (
          <p className="hint">Chưa có entity nào. Thêm ở tab Data.</p>
        ) : (
          <table className="roles-matrix">
            <thead>
              <tr>
                <th>Entity</th>
                <th>Chỉ chủ sở hữu</th>
                {roles.map((role) => (
                  <th key={role}>
                    {role}
                    {role !== 'admin' && (
                      <div className="roles-bulk">
                        <button type="button" aria-label={`Cho ${role} toàn quyền mọi entity`} onClick={() => setMany(project.entities.map((e) => [e.name, role]), ALL)}>
                          Tất cả
                        </button>
                        <button type="button" aria-label={`Bỏ hết quyền của ${role}`} onClick={() => setMany(project.entities.map((e) => [e.name, role]), NONE)}>
                          Bỏ
                        </button>
                      </div>
                    )}
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {project.entities.map((entity) => (
                <tr key={entity.name}>
                  <th scope="row">{entity.name}</th>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`ownerOnly: ${entity.name}`}
                      checked={entity.ownerOnly}
                      onChange={(e) => updateProject((p) => setOwnerOnly(p, entity.name, e.target.checked))}
                    />
                  </td>
                  {roles.map((role) => {
                    const granted = effectivePermissions(project, entity.name, role)
                    return (
                      <td key={role}>
                        <div className="roles-cell">
                          {PERMISSION_ACTIONS.map((action) => (
                            <label key={action} title={ACTION_NAMES[action]}>
                              <input
                                type="checkbox"
                                aria-label={`${entity.name} ${role} ${action}`}
                                checked={granted.includes(action)}
                                disabled={role === 'admin'}
                                onChange={(e) => updateProject((p) => setPermission(p, entity.name, role, action, e.target.checked))}
                              />
                              {action}
                            </label>
                          ))}
                        </div>
                      </td>
                    )
                  })}
                  <td>
                    <div className="roles-bulk">
                      <button type="button" aria-label={`Cho mọi role toàn quyền trên ${entity.name}`} onClick={() => setMany(editable.map((r) => [entity.name, r]), ALL)}>
                        Tất cả
                      </button>
                      <button type="button" aria-label={`Bỏ hết quyền trên ${entity.name}`} onClick={() => setMany(editable.map((r) => [entity.name, r]), NONE)}>
                        Bỏ
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="hint">C = tạo, R = đọc, U = sửa, D = xóa. Entity chưa chỉnh dùng mặc định: admin đủ quyền, user chỉ đọc.</p>
      </section>
    </div>
  )
}
