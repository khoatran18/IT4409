import { useEffect, useState } from 'react'
import { Database, Shield, LayoutDashboard, Palette, ShieldCheck, Code2, Rocket, Save, Share2, RefreshCw } from 'lucide-react'
import { NavLink, useBlocker, useParams } from 'react-router'
import { useSchemaStore } from '../../../core/schema-store'
import { Alert } from '../../../shared/ui/Alert'
import { Button } from '../../../shared/ui/Button'
import { DataTab } from '../../data'
import { EditorPage } from '../../design'
import { CodeTab } from '../../code'
import { GenerateTab } from '../../generate'
import { RolesTab } from '../../roles'
import { SecurityTab } from '../../security'
import { ThemeTab } from '../../theme'
import { ShareDialog } from '../../sharing'
import { useAuthStore } from '../../auth'
import { CONFLICT_MESSAGE, useIsDirty, useProjectSession } from '../store'
import './ProjectPage.css'

const TABS = [
  { key: 'data', label: 'Data', icon: Database },
  { key: 'roles', label: 'Roles', icon: Shield },
  { key: 'design', label: 'Design', icon: LayoutDashboard },
  { key: 'theme', label: 'Giao diện', icon: Palette },
  { key: 'security', label: 'Bảo mật', icon: ShieldCheck },
  { key: 'code', label: 'Xem code', icon: Code2 },
  { key: 'generate', label: 'Generate', icon: Rocket },
] as const

const UNSAVED_MESSAGE = 'Bạn có thay đổi chưa lưu. Rời đi sẽ mất các thay đổi này.'

export function ProjectPage() {
  const { id = '', tab } = useParams()
  const role = useAuthStore((s) => s.user?.role)
  const [sharing, setSharing] = useState(false)
  const name = useSchemaStore((s) => s.project.meta.name)
  const { status, error, conflict, saving, access, open, save } = useProjectSession()
  const readOnly = access === 'view'
  const tabs = readOnly ? TABS.filter((t) => t.key !== 'generate') : TABS
  const activeTab = tabs.find((t) => t.key === tab)?.key ?? 'data'
  const canShare = !readOnly && role !== undefined && role !== 'user'
  const dirty = useIsDirty()

  useEffect(() => {
    void open(id)
  }, [id, open])

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const blocker = useBlocker(({ nextLocation }) => dirty && !nextLocation.pathname.startsWith(`/projects/${id}`))
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (window.confirm(UNSAVED_MESSAGE)) blocker.proceed()
    else blocker.reset()
  }, [blocker])

  if (status === 'loading' || status === 'idle') return <p className="hint">Đang tải...</p>
  if (status === 'failed') return <Alert>{error?.message ?? 'Không tải được project'}</Alert>

  return (
    <section className="project-page">
      <header className="project-page__header">
        <h1>{name}</h1>
        {dirty && <span className="project-page__dirty">● Chưa lưu</span>}
        {canShare && (
          <Button variant="secondary" onClick={() => setSharing((v) => !v)} icon={Share2}>
            Chia sẻ
          </Button>
        )}
        <Button icon={Save} onClick={() => void save()} disabled={!dirty || saving || readOnly}>
          {saving ? 'Đang lưu...' : 'Lưu'}
        </Button>
      </header>
      {readOnly && <Alert tone="info">Bạn chỉ có quyền xem project này. Thay đổi sẽ không lưu được và bạn không thể Generate.</Alert>}
      {sharing && canShare && <ShareDialog projectId={id} onClose={() => setSharing(false)} />}
      {conflict ? (
        <Alert>
          {CONFLICT_MESSAGE}{' '}
          <Button variant="secondary" onClick={() => void open(id)} icon={RefreshCw}>
            Tải lại
          </Button>
        </Alert>
      ) : (
        error && (
          <Alert>
            {error.message}
            {error.details?.map((d) => (
              <div key={`${d.path}:${d.message}`}>
                {d.path}: {d.message}
              </div>
            ))}
          </Alert>
        )
      )}
      <nav className="project-page__tabs" aria-label="Màn hình dự án">
        {tabs.map((t) => (
          <NavLink key={t.key} to={`/projects/${id}/${t.key}`} className={activeTab === t.key ? 'active' : undefined}>
            <t.icon size={15} aria-hidden />
            {t.label}
          </NavLink>
        ))}
      </nav>
      <div className={activeTab === 'design' ? 'project-page__body project-page__body--flush' : 'project-page__body'}>
        {activeTab === 'data' && <DataTab />}
        {activeTab === 'roles' && <RolesTab />}
        {activeTab === 'design' && <EditorPage />}
        {activeTab === 'theme' && <ThemeTab />}
        {activeTab === 'security' && <SecurityTab />}
        {activeTab === 'code' && <CodeTab key={id} projectId={id} dirty={dirty} />}
        {activeTab === 'generate' && <GenerateTab projectId={id} dirty={dirty} />}
      </div>
    </section>
  )
}
