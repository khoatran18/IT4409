export function FieldError({ id, message, className = '' }: { id: string; message?: string; className?: string }) {
  return message ? <span className={`ui-field-error ${className}`} id={id} role="alert">{message}</span> : null
}
