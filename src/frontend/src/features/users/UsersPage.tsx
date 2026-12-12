// [CodeFlow · frontend Studio]
// Trang quản lý tài khoản Studio (chỉ admin): tạo, đổi role, khóa.

import { useEffect, useState, type FormEvent } from 'react'
import { UserPlus } from 'lucide-react'
import { fieldApiError, getApiError, userMessage } from '../../shared/api'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { Card } from '../../shared/ui/Card'
import { useFormErrors } from '../../shared/api/useFormErrors'
import { FieldError } from '../../shared/ui/FieldError'
import { emailError, passwordError } from '../../shared/validation'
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
  const [creating, setCreating] = useState(false)
  const [updating, setUpdating] = useState<string>()
  const [updateError, setUpdateError] = useState<{ id: string; message: string }>()
  const errors = useFormErrors()
  const invalidEmail = emailError(email)
  const invalidPassword = passwordError(password)
  const emailIssue = (email !== '' ? invalidEmail : undefined) ?? errors.field('email')
  const passwordIssue = (password !== '' ? invalidPassword : undefined) ?? errors.field('password')
  const roleIssue = (!ROLES.includes(role) ? 'Chọn role trong danh sách' : undefined) ?? errors.field('role')
  const disabled = Boolean(creating || invalidEmail || invalidPassword || emailIssue || passwordIssue || roleIssue)
  const createError = errors.general('email', 'password', 'role')

  useEffect(() => {
    if (!isAdmin) return
    usersApi
      .list()
      .then(setAccounts)
      .catch((err) => setError(userMessage(getApiError(err).message)))
  }, [isAdmin, refresh])

  if (!isAdmin) return <Alert>Chỉ admin mới quản lý được tài khoản.</Alert>

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    if (disabled) return
    setNotice(null)
    errors.clear()
    setCreating(true)
    try {
      const created = await usersApi.create({ email: email.trim(), password, role })
      setNotice(`Đã tạo ${created.email} (${created.role})`)
      setEmail('')
      setPassword('')
      setRefresh((n) => n + 1)
    } catch (err) {
      errors.set(err)
    } finally {
      setCreating(false)
    }
  }

  async function handleRoleChange(account: Account, next: Role) {
    if (updating || account.id === selfId || next === account.role || !ROLES.includes(next)) return
    setUpdateError(undefined)
    setNotice(null)
    setUpdating(account.id)
    try {
      const updated = await usersApi.updateRole(account.id, next)
      setAccounts((items) => items?.map((item) => item.id === account.id ? { ...item, role: updated.role } : item) ?? null)
      setNotice(`Đã đổi role của ${account.email} thành ${updated.role}.`)
    } catch (err) {
      const apiError = getApiError(err)
      setUpdateError({ id: account.id, message: fieldApiError(apiError, 'role') ?? userMessage(apiError.message) })
    } finally {
      setUpdating(undefined)
    }
  }

  return (
    <section>
      <PageHeader title="Tài khoản" />
      <Card className="users-card">
        <form noValidate onSubmit={handleCreate} className="users-add">
          <Input label="Email" name="accountEmail" type="email" value={email} error={emailIssue}
            onChange={(e) => {
              setEmail(e.target.value)
              errors.clear('email')
            }} />
          <Input
            label="Mật khẩu"
            name="accountPassword"
            type="password"
            autoComplete="new-password"
            value={password}
            error={passwordIssue}
            onChange={(e) => {
              setPassword(e.target.value)
              errors.clear('password')
            }}
          />
          <label className="ui-field">
            <span>Role</span>
            <select className="ui-select" name="accountRole" value={role}
              aria-invalid={Boolean(roleIssue)} aria-describedby={roleIssue ? 'account-role-error' : undefined}
              onChange={(e) => {
                setRole(e.target.value as Role)
                errors.clear('role')
              }}>
              {ROLES.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            <FieldError id="account-role-error" message={roleIssue} />
          </label>
          <Button type="submit" icon={UserPlus} disabled={disabled} title={invalidEmail || invalidPassword ? 'Nhập email và mật khẩu hợp lệ' : undefined}>
            Tạo tài khoản
          </Button>
        </form>
        {createError && <Alert>{createError}</Alert>}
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
                    disabled={a.id === selfId || updating !== undefined}
                    aria-invalid={updateError?.id === a.id}
                    aria-describedby={updateError?.id === a.id ? `role-error-${a.id}` : undefined}
                    title={a.id === selfId ? 'Không thể đổi role của chính mình' : undefined}
                    onChange={(e) => handleRoleChange(a, e.target.value as Role)}
                  >
                    {ROLES.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                  <FieldError id={`role-error-${a.id}`} message={updateError?.id === a.id ? updateError.message : undefined} />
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
