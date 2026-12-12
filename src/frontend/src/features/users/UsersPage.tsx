import { useEffect, useState, type FormEvent } from 'react'
import { UserPlus } from 'lucide-react'
import { getApiError } from '../../shared/api'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { Card } from '../../shared/ui/Card'
import { Input } from '../../shared/ui/Input'
import { PageHeader } from '../../shared/ui/PageHeader'
import { useAuthStore, type Role } from '../auth'
import { usersApi, type Account } from './api'
import './UsersPage.css'

const ROLES: Role[] = ['user', 'staff', 'admin']

export function UsersPage() {
  const isAdmin = useAuthStore((s) => s.user?.role === 'admin')
  const selfId = useAuthStore((s) => s.user?.id)
  const [accounts, setAccounts] = useState<Account[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<Role>('user')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    if (!isAdmin) return
    usersApi
      .list()
      .then(setAccounts)
      .catch((err) => setError(getApiError(err).message))
  }, [isAdmin, refresh])

  if (!isAdmin) return <Alert>Chỉ admin mới quản lý được tài khoản.</Alert>

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setNotice(null)
    if (!email.trim() || password.length < 8) {
      setError('Nhập email và mật khẩu từ 8 ký tự')
      return
    }
    try {
      const created = await usersApi.create({ email: email.trim(), password, role })
      setNotice(`Đã tạo ${created.email} (${created.role})`)
      setEmail('')
      setPassword('')
      setRefresh((n) => n + 1)
    } catch (err) {
      setError(getApiError(err).message)
    }
  }

  async function handleRoleChange(account: Account, next: Role) {
    setError(null)
    setNotice(null)
    try {
      await usersApi.updateRole(account.id, next)
      setNotice(`Đã đổi role của ${account.email} thành ${next}. Có hiệu lực khi tài khoản đăng nhập lại.`)
      setRefresh((n) => n + 1)
    } catch (err) {
      setError(getApiError(err).message)
    }
  }

  return (
    <section>
      <PageHeader title="Tài khoản" />
      <Card className="users-card">
        <form onSubmit={handleCreate} className="users-add">
          <Input label="Email" name="accountEmail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input
            label="Mật khẩu (từ 8 ký tự)"
            name="accountPassword"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <label className="ui-field">
            <span>Role</span>
            <select className="ui-select" name="accountRole" value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {ROLES.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <Button type="submit" icon={UserPlus}>
            Tạo tài khoản
          </Button>
        </form>
      </Card>
      {error && <Alert>{error}</Alert>}
      {notice && (
        <p className="hint" role="status">
          {notice}
        </p>
      )}
      {!accounts && !error && <p className="hint">Đang tải...</p>}
      {accounts && (
        <table className="ui-table users-table">
          <thead>
            <tr>
              <th>Email</th>
              <th>Role</th>
              <th>Ngày tạo</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.id}>
                <td>{a.email}</td>
                <td>
                  <select
                    className="ui-select"
                    aria-label={`Role của ${a.email}`}
                    value={a.role}
                    disabled={a.id === selfId}
                    title={a.id === selfId ? 'Không thể đổi role của chính mình' : undefined}
                    onChange={(e) => handleRoleChange(a, e.target.value as Role)}
                  >
                    {ROLES.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </td>
                <td>{new Date(a.createdAt).toLocaleDateString('vi-VN')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
