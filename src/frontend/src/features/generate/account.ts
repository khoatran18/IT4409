const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const UNSAFE_PASSWORD = /['\\\p{Cc}]/u

export function validateAccount(email: string, password: string): Record<'email' | 'password', string | null> {
  return {
    email: EMAIL_PATTERN.test(email.trim()) ? null : 'Email không đúng định dạng',
    password:
      password.length < 8
        ? 'Mật khẩu cần ít nhất 8 ký tự'
        : UNSAFE_PASSWORD.test(password)
          ? "Mật khẩu không được chứa dấu ', dấu \\ hoặc ký tự điều khiển"
          : null,
  }
}
