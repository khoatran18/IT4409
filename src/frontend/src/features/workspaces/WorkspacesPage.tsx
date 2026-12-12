// [CodeFlow · frontend Studio]
// Trang workspace: tạo nhóm làm việc, thêm và gỡ thành viên.

import { useEffect, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { useParams, Link } from 'react-router'
import { getApiError, userMessage } from '../../shared/api'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { Card } from '../../shared/ui/Card'
import { useFormErrors } from '../../shared/api/useFormErrors'
import { FieldError } from '../../shared/ui/FieldError'
import { emailError, nameError } from '../../shared/validation'
import { Input } from '../../shared/ui/Input'
import { PageHeader } from '../../shared/ui/PageHeader'
import { useAuthStore, type Role } from '../auth'
import { workspacesApi, type Member, type Workspace } from './api'
import './WorkspacesPage.css'

const MEMBER_ROLES: Role[] = ['staff', 'user']

function MemberPanel({ workspace, isAdmin }: { workspace: Workspace; isAdmin: boolean }) {
  const [members, setMembers] = useState<Member[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('staff')
  const [adding, setAdding] = useState(false)
  const addErrors = useFormErrors()
  const invalidEmail = emailError(email)
  const emailIssue = (email !== '' ? invalidEmail : undefined) ?? addErrors.field('email')
  const roleIssue = (!MEMBER_ROLES.includes(role) ? 'Chọn role trong danh sách' : undefined) ?? addErrors.field('role')
  const addDisabled = Boolean(adding || invalidEmail || emailIssue || roleIssue)
  const addError = addErrors.general('email', 'role')

  const [refresh, setRefresh] = useState(0)
  const reload = () => setRefresh((n) => n + 1)

  useEffect(() => {
    workspacesApi
      .members(workspace.id)
      .then(setMembers)
      .catch((err) => setError(userMessage(getApiError(err).message)))
  }, [workspace.id, refresh])

  async function handleAdd(e: FormEvent) {
    e.preventDefault()
    if (!isAdmin || addDisabled) return
    addErrors.clear()
    setAdding(true)
    try {
      await workspacesApi.addMember(workspace.id, email.trim(), role)
      setEmail('')
      reload()
    } catch (err) {
      addErrors.set(err)
    } finally {
      setAdding(false)
    }
  }

  async function handleRemove(member: Member) {
    setError(null)
    try {
      await workspacesApi.removeMember(workspace.id, member.userId)
      reload()
    } catch (err) {
      setError(userMessage(getApiError(err).message))
    }
  }

  return (
    <section className="workspace-members">
      <h2>Thành viên của {workspace.name}</h2>
      {error && <Alert>{error}</Alert>}
      {!members && !error && <p className="hint">Đang tải...</p>}
      {members && (
        <table className="ui-table workspace-table">
          <thead>
            <tr>
              <th>Email</th>
              <th>Role</th>
              {isAdmin && <th />}
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.userId}>
                <td>{m.email}</td>
                <td>{m.role}</td>
                {isAdmin && (
                  <td>
                    <Button variant="secondary" onClick={() => void handleRemove(m)}>
                      Gỡ {m.email}
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {isAdmin && (
        <Card className="workspace-card">
          <form noValidate onSubmit={handleAdd} className="workspace-add">
            <Input label="Email thành viên" name="memberEmail" type="email" value={email} error={emailIssue}
              onChange={(e) => {
                setEmail(e.target.value)
                addErrors.clear('email')
              }} />
            <label className="ui-field">
              <span>Role trong Workspace</span>
              <select className="ui-select" value={role} aria-invalid={Boolean(roleIssue)}
                aria-describedby={roleIssue ? 'member-role-error' : undefined}
                onChange={(e) => {
                  setRole(e.target.value as Role)
                  addErrors.clear('role')
                }}>
                {MEMBER_ROLES.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
              <FieldError id="member-role-error" message={roleIssue} />
            </label>
            <Button type="submit" icon={Plus} disabled={addDisabled} title={invalidEmail ? 'Nhập email thành viên hợp lệ' : undefined}>Thêm thành viên</Button>
          </form>
          {addError && <Alert>{addError}</Alert>}
        </Card>
      )}
    </section>
  )
}

export function WorkspacesPage() {
  const { id } = useParams()
  const isAdmin = useAuthStore((s) => s.user?.role === 'admin')
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const createErrors = useFormErrors()
  const invalidName = nameError(name, 100, true)
  const nameIssue = (name !== '' ? invalidName : undefined) ?? createErrors.field('name')
  const createDisabled = Boolean(creating || invalidName || nameIssue)
  const createError = createErrors.general('name')

  const [refresh, setRefresh] = useState(0)
  const reload = () => setRefresh((n) => n + 1)

  useEffect(() => {
    workspacesApi
      .list()
      .then(setWorkspaces)
      .catch((err) => setError(userMessage(getApiError(err).message)))
  }, [refresh])

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    if (!isAdmin || createDisabled) return
    createErrors.clear()
    setCreating(true)
    try {
      await workspacesApi.create(name.trim())
      setName('')
      reload()
    } catch (err) {
      createErrors.set(err)
    } finally {
      setCreating(false)
    }
  }

  const selected = workspaces?.find((w) => w.id === id)

  return (
    <section>
      <PageHeader title="Workspace" />
      {isAdmin && (
        <Card className="workspace-card">
          <form noValidate onSubmit={handleCreate} className="workspace-add">
            <Input label="Tên Workspace mới" name="workspaceName" value={name} error={nameIssue}
              onChange={(e) => {
                setName(e.target.value)
                createErrors.clear('name')
              }} />
            <Button type="submit" icon={Plus} disabled={createDisabled} title={invalidName ? 'Nhập tên Workspace hợp lệ' : undefined}>Tạo Workspace</Button>
          </form>
          {createError && <Alert>{createError}</Alert>}
        </Card>
      )}
      {error && <Alert>{error}</Alert>}
      {!workspaces && !error && <p className="hint">Đang tải...</p>}
      {workspaces?.length === 0 && <div className="ui-empty">Bạn chưa thuộc Workspace nào.</div>}
      {workspaces && workspaces.length > 0 && (
        <ul className="ui-list workspace-list">
          {workspaces.map((w) => (
            <li key={w.id} className={w.id === id ? 'active' : undefined}>
              <Link to={`/workspaces/${w.id}`}>{w.name}</Link>
              <span>
                {w._count.members} thành viên, {w._count.projects} project
              </span>
            </li>
          ))}
        </ul>
      )}
      {selected && <MemberPanel key={selected.id} workspace={selected} isAdmin={isAdmin} />}
    </section>
  )
}
