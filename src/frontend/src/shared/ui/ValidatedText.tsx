// [CodeFlow · frontend Studio]
// Ô nhập có kiểm tra ngay khi gõ và chỉ ghi giá trị hợp lệ vào schema.

import { useId, useState, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { FieldError } from './FieldError'

interface ValidationProps {
  value: string
  onValid: (value: string) => void
  validate: (value: string) => string | undefined
  error?: string
  commitOnBlur?: boolean
}

type Props = ValidationProps & (
  | (Omit<InputHTMLAttributes<HTMLInputElement>, 'value'> & { multiline?: false })
  | (Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value'> & { multiline: true })
)

export function ValidatedText({ value, validate, onValid, error, commitOnBlur, multiline, ...props }: Props) {
  const [draft, setDraft] = useState<string>()
  const id = useId()
  const current = draft ?? value
  const message = validate(current) ?? error

  function change(next: string) {
    if (commitOnBlur || validate(next)) {
      setDraft(next)
      return
    }
    setDraft(undefined)
    onValid(next)
  }

  function commit() {
    if (commitOnBlur && draft !== undefined && !validate(draft)) onValid(draft)
    setDraft(undefined)
  }

  // Khi rời ô, bỏ bản gõ sai để lần bấm Lưu chỉ dùng giá trị hợp lệ gần nhất.
  const binding = {
    value: current,
    'aria-invalid': Boolean(message),
    'aria-describedby': message ? id : undefined,
    onBlur: commit,
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (commitOnBlur && event.key === 'Enter' && !validate(current)) commit()
    },
  }
  return (
    <>
      {multiline ? (
        <textarea {...props as TextareaHTMLAttributes<HTMLTextAreaElement>} {...binding} onChange={(e) => change(e.target.value)} />
      ) : (
        <input {...props as InputHTMLAttributes<HTMLInputElement>} {...binding} onChange={(e) => change(e.target.value)} />
      )}
      <FieldError id={id} message={message} />
    </>
  )
}
