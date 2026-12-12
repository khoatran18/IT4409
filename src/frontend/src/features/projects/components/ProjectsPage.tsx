import { useEffect, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { getApiError } from '../../../shared/api'
import { Alert } from '../../../shared/ui/Alert'
import { Badge } from '../../../shared/ui/Badge'
import { Button } from '../../../shared/ui/Button'
import { Card } from '../../../shared/ui/Card'
import { Input } from '../../../shared/ui/Input'
import { PageHeader } from '../../../shared/ui/PageHeader'
import { useAuthStore } from '../../auth'
import { workspacesApi, type Workspace } from '../../workspaces'
import { projectsApi, type ProjectList } from '../api'
import './ProjectsPage.css'

export function ProjectsPage() {
  const navigate = useNavigate()
  const role = useAuthStore((s) => s.user?.role)
  const canCreate = role === 'admin' || role === 'staff'
  const [result, setResult] = useState<ProjectList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [filter, setFilter] = useState('')
  const [name, setName] = useState('')
  const [workspaceId, setWorkspaceId] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  useEffect(() => {
    workspacesApi.list().then(setWorkspaces, () => setWorkspaces([]))
  }, [])

  useEffect(() => {
    projectsApi
      .list(1, 50, filter || undefined)
      .then(setResult)
      .catch((err) => setError(getApiError(err).message))
  }, [filter])

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setCreateError('Nhập tên project')
      return
    }
    setCreating(true)
    setCreateError(null)
    try {
      const project = await projectsApi.create(trimmed, workspaceId || undefined)
      navigate(`/projects/${project.id}`)
    } catch (err) {
      setCreateError(getApiError(err).message)
      setCreating(false)
    }
  }

  const workspaceName = (id: string | null) => workspaces.find((w) => w.id === id)?.name

  return (
    <section>
      <PageHeader title="Project của tôi" />
      {canCreate && (
        <Card className="project-create-card">
        <form onSubmit={handleCreate} className="project-create">
          <Input label="Tên project mới" name="name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
          <label className="ui-field">
            <span>Workspace</span>
            <select className="ui-select" value={workspaceId} onChange={(e) => setWorkspaceId(e.target.value)}>
              <option value="">(không thuộc Workspace)</option>
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" disabled={creating} icon={Plus}>
            Tạo project
          </Button>
        </form>
        </Card>
      )}
      {createError && <Alert>{createError}</Alert>}
      {workspaces.length > 0 && (
        <label className="ui-field project-filter">
          <span>Lọc theo Workspace</span>
          <select className="ui-select" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">Tất cả</option>
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && <Alert>{error}</Alert>}
      {!error && !result && <p className="hint">Đang tải...</p>}
      {result?.data.length === 0 && <div className="ui-empty">Chưa có project nào.</div>}
      {result && result.data.length > 0 && (
        <ul className="ui-list project-list">
          {result.data.map((project) => (
            <li key={project.id}>
              <div className="project-list__main">
                <Link to={`/projects/${project.id}`} className="project-list__name">
                  {project.name}
                </Link>
                <span className="project-list__meta">
                  cập nhật {new Date(project.updatedAt).toLocaleString('vi-VN')}
                </span>
              </div>
              {workspaceName(project.workspaceId) && <Badge>Workspace {workspaceName(project.workspaceId)}</Badge>}
              {project.access === 'view' && <Badge>chỉ xem</Badge>}
              <Badge tone="accent">v{project.version}</Badge>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
