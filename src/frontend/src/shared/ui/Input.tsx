// [CodeFlow · frontend Studio]
// Ô nhập dùng chung của giao diện Studio.

import { useId, useState, type InputHTMLAttributes } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { FieldError } from './FieldError'
import './ui.css'

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  error?: string
}

export function Input({ label, id, error, ...props }: InputProps) {
  const generatedId = useId()
  const inputId = id ?? props.name ?? generatedId
  const errorId = `${inputId}-error`
  const [shown, setShown] = useState(false)
  const isPassword = props.type === 'password'
  const field = (
    <input id={inputId} className="ui-input" {...props} type={isPassword && shown ? 'text' : props.type}
      aria-invalid={error ? true : props['aria-invalid']}
      aria-describedby={[props['aria-describedby'], error && errorId].filter(Boolean).join(' ') || undefined} />
  )
  return (
    <label className="ui-field" htmlFor={inputId}>
      <span>{label}</span>
      {isPassword ? (
        <span className="ui-password">
          {field}
          <button type="button" className="ui-password__toggle" aria-label={shown ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            aria-pressed={shown} onClick={() => setShown((value) => !value)}>
            {shown ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
          </button>
        </span>
      ) : field}
      <FieldError id={errorId} message={error} />
    </label>
  )
}
