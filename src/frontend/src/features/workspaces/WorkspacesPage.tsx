import { useEffect, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { useParams, Link } from 'react-router'
import { getApiError } from '../../shared/api'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { Card } from '../../shared/ui/Card'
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

  const [refresh, setRefresh] = useState(0)
  const reload = () => setRefresh((n) => n + 1)

  useEffect(() => {
    workspacesApi
      .members(workspace.id)
      .then(setMembers)
      .catch((err) => setError(getApiError(err).message))
  }, [workspace.id, refresh])

  async function handleAdd(e: FormEvent) {
    e.preventDefault()
    if (!email.trim()) return
    setError(null)
    try {
      await workspacesApi.addMember(workspace.id, email.trim(), role)
      setEmail('')
      reload()
    } catch (err) {
      setError(getApiError(err).message)
    }
  }

  async function handleRemove(member: Member) {
    setError(null)
    try {
      await workspacesApi.removeMember(workspace.id, member.userId)
      reload()
    } catch (err) {
      setError(getApiError(err).message)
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
        <form onSubmit={handleAdd} className="workspace-add">
          <Input label="Email thành viên" name="memberEmail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <label className="ui-field">
            <span>Role trong Workspace</span>
            <select className="ui-select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {MEMBER_ROLES.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <Button type="submit" icon={Plus}>Thêm thành viên</Button>
        </form>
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

  const [refresh, setRefresh] = useState(0)
  const reload = () => setRefresh((n) => n + 1)

  useEffect(() => {
    workspacesApi
      .list()
      .then(setWorkspaces)
      .catch((err) => setError(getApiError(err).message))
  }, [refresh])

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Nhập tên Workspace')
      return
    }
    setError(null)
    try {
      await workspacesApi.create(trimmed)
      setName('')
      reload()
    } catch (err) {
      setError(getApiError(err).message)
    }
  }

  const selected = workspaces?.find((w) => w.id === id)

  return (
    <section>
      <PageHeader title="Workspace" />
      {isAdmin && (
        <Card className="workspace-card">
        <form onSubmit={handleCreate} className="workspace-add">
          <Input label="Tên Workspace mới" name="workspaceName" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" icon={Plus}>Tạo Workspace</Button>
        </form>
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
