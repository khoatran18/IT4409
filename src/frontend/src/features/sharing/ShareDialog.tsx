import { useEffect, useState, type FormEvent } from 'react'
import { getApiError } from '../../shared/api'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { Input } from '../../shared/ui/Input'
import { sharingApi, type AccessLevel, type AuditEntry, type Grant } from './api'
import './ShareDialog.css'

const ACTION_LABEL: Record<AuditEntry['action'], string> = {
  'grant.create': 'cấp',
  'grant.update': 'đổi quyền',
  'grant.revoke': 'thu hồi',
}

interface ShareDialogProps {
  projectId: string
  onClose: () => void
}

export function ShareDialog({ projectId, onClose }: ShareDialogProps) {
  const [grants, setGrants] = useState<Grant[] | null>(null)
  const [audit, setAudit] = useState<AuditEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [level, setLevel] = useState<AccessLevel>('view')

  // đổi `refresh` để nạp lại sau khi cấp hoặc thu hồi
  const [refresh, setRefresh] = useState(0)
  const reload = () => setRefresh((n) => n + 1)

  useEffect(() => {
    Promise.all([sharingApi.list(projectId), sharingApi.audit(projectId)])
      .then(([g, a]) => {
        setGrants(g)
        setAudit(a)
      })
      .catch((err) => setError(getApiError(err).message))
  }, [projectId, refresh])

  async function handleGrant(e: FormEvent) {
    e.preventDefault()
    if (!email.trim()) {
      setError('Nhập email người được chia sẻ')
      return
    }
    setError(null)
    try {
      await sharingApi.grant(projectId, email.trim(), level)
      setEmail('')
      reload()
    } catch (err) {
      setError(getApiError(err).message)
    }
  }

  async function handleRevoke(grant: Grant) {
    setError(null)
    try {
      await sharingApi.revoke(projectId, grant.userId)
      reload()
    } catch (err) {
      setError(getApiError(err).message)
    }
  }

  return (
    <section className="share-dialog" aria-label="Chia sẻ project">
      <header>
        <h2>Chia sẻ project</h2>
        <Button variant="secondary" onClick={onClose}>
          Đóng
        </Button>
      </header>
      {error && <Alert>{error}</Alert>}

      <form onSubmit={handleGrant} className="share-dialog__add">
        <Input label="Email" name="shareEmail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="ui-field">
          <span>Quyền</span>
          <select className="ui-select" value={level} onChange={(e) => setLevel(e.target.value as AccessLevel)}>
            <option value="view">view (xem)</option>
            <option value="edit">edit (sửa, generate)</option>
          </select>
        </label>
        <Button type="submit">Cấp quyền</Button>
      </form>
      <p className="share-dialog__hint">
        Chỉ cấp được cho role thấp hơn mình và không vượt quá quyền mình đang có. Mức edit chỉ dành cho staff trở lên.
      </p>

      <h3>Đã chia sẻ</h3>
      {!grants && !error && <p>Đang tải...</p>}
      {grants?.length === 0 && <p>Chưa chia sẻ cho ai.</p>}
      {grants && grants.length > 0 && (
        <ul className="share-dialog__grants">
          {grants.map((g) => (
            <li key={g.userId}>
              <span>
                {g.email} ({g.role})
              </span>
              <strong>{g.level}</strong>
              <Button variant="secondary" onClick={() => void handleRevoke(g)}>
                Thu hồi {g.email}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <h3>Nhật ký</h3>
      {audit?.length === 0 && <p>Chưa có thay đổi quyền.</p>}
      {audit && audit.length > 0 && (
        <ul className="share-dialog__audit">
          {audit.map((a) => (
            <li key={a.id}>
              {new Date(a.createdAt).toLocaleString('vi-VN')}: {ACTION_LABEL[a.action]} {a.detail?.level ?? ''} cho{' '}
              {a.detail?.targetEmail ?? a.targetUserId}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
