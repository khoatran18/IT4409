import { useId, type InputHTMLAttributes } from 'react'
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
  return (
    <label className="ui-field" htmlFor={inputId}>
      <span>{label}</span>
      <input id={inputId} className="ui-input" {...props} aria-invalid={error ? true : props['aria-invalid']}
        aria-describedby={[props['aria-describedby'], error && errorId].filter(Boolean).join(' ') || undefined} />
      <FieldError id={errorId} message={error} />
    </label>
  )
}
