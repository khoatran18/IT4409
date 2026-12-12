// [CodeFlow · frontend Studio]
// Kiểm tra email và mật khẩu admin của app sinh ra trước khi gửi.

import { emailError, passwordError } from '../../shared/validation'

// Seed dùng z.email(), chỉ nhận phần tên và tên miền ASCII.
const SEED_EMAIL = /^[A-Za-z0-9_+.-]+@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/
const UNSAFE_PASSWORD = /['\\\p{Cc}]/u

export function validateAccount(email: string, password: string) {
  return {
    email: emailError(email) ?? (SEED_EMAIL.test(email.trim()) ? undefined : 'Email admin không đúng định dạng'),
    password: passwordError(password) ?? (UNSAFE_PASSWORD.test(password) ? 'Mật khẩu chứa ký tự không hợp lệ' : undefined),
  }
}
