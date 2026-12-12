// [CodeFlow · frontend Studio]
// Form dùng chung cho đăng nhập và đăng ký của Studio, có kiểm tra khi gõ.

import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useFormErrors } from '../../../shared/api/useFormErrors'
import { emailError, passwordError } from '../../../shared/validation'
import { Button } from '../../../shared/ui/Button'
import { Input } from '../../../shared/ui/Input'
import { ThemeToggle } from '../../../shared/ui/ThemeToggle'
import './AuthForm.css'

interface AuthFormProps {
  title: string
  submitText: string
  onSubmit: (email: string, password: string) => Promise<void>
  footer: { text: string; linkText: string; to: string }
}

export function AuthForm({ title, submitText, onSubmit, footer }: AuthFormProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const errors = useFormErrors()
  const invalidEmail = emailError(email)
  const invalidPassword = passwordError(password, title !== 'Đăng nhập')
  const emailIssue = (email !== '' ? invalidEmail : undefined) ?? errors.field('email')
  const passwordIssue = (password !== '' ? invalidPassword : undefined) ?? errors.field('password')
  const error = errors.general('email', 'password')
  const [submitting, setSubmitting] = useState(false)
  const disabled = Boolean(submitting || invalidEmail || invalidPassword || emailIssue || passwordIssue)
  const navigate = useNavigate()
  const location = useLocation()

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (disabled) return
    errors.clear()
    setSubmitting(true)
    try {
      await onSubmit(email.trim(), password)
      const from = (location.state as { from?: unknown } | null)?.from
      navigate(typeof from === 'string' && /^\/(?!\/)/.test(from) ? from : '/', { replace: true })
    } catch (err) {
      errors.set(err)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-page__theme">
        <ThemeToggle />
      </div>
      <form className="auth-form" noValidate onSubmit={handleSubmit}>
        <div className="auth-form__brand">
          <span className="auth-form__logo" aria-hidden="true">
            CF
          </span>
          CodeFlow Studio
        </div>
        <h1>{title}</h1>
        <Input
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          error={emailIssue}
          onChange={(e) => {
            setEmail(e.target.value)
            errors.clear('email')
          }}
        />
        <Input
          label="Mật khẩu"
          name="password"
          type="password"
          autoComplete={title === 'Đăng nhập' ? 'current-password' : 'new-password'}
          required
          value={password}
          error={passwordIssue}
          onChange={(e) => {
            setPassword(e.target.value)
            errors.clear('password')
          }}
        />
        {error && (
          <p role="alert" className="auth-form__error">
            {error}
          </p>
        )}
        <Button type="submit" disabled={disabled} title={invalidEmail || invalidPassword ? 'Nhập email và mật khẩu hợp lệ' : undefined}>
          {submitText}
        </Button>
        <p className="auth-form__footer">
          {footer.text} <Link to={footer.to}>{footer.linkText}</Link>
        </p>
      </form>
    </div>
  )
}
