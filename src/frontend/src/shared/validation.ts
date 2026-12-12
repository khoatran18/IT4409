// [CodeFlow · frontend Studio]
// Giới hạn và hàm kiểm tra chuỗi dùng chung ở giao diện Studio (tên, ngày, độ dài) để báo lỗi ngay
// khi gõ.

// Cùng giới hạn với schema-validator/db-limits.ts để lỗi hiện trước khi gửi.
export const LIMITS = {
  projectName: 60,
  identifier: 50,
  string: 255,
  text: 65535,
  enumOptions: 100,
  pageTitle: 100,
  pageRoute: 200,
  yearMin: 1000,
  yearMax: 9999,
} as const

export function textError(value: string, max: number): string | undefined {
  if (/[\p{Cs}]/u.test(value) || value.includes('\0')) return 'Có ký tự không hợp lệ'
  if (value.length > max) return `Tối đa ${max} ký tự`
}

export function nameError(value: string, max: number, countCharacters = false): string | undefined {
  if (!value.trim()) return 'Nhập tên'
  const trimmed = value.trim()
  return textError(trimmed, countCharacters ? Infinity : max) ??
    (countCharacters && [...trimmed].length > max ? `Tối đa ${max} ký tự` : undefined)
}

export function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.length !== 10) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return year >= LIMITS.yearMin && year <= LIMITS.yearMax &&
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export function emailError(value: string): string | undefined {
  const email = value.trim()
  const [local, domain, extra] = email.split('@')
  if (byteLength(email) > 254 || !local || byteLength(local) > 64 || !domain || extra !== undefined ||
      /[\s\p{Cc}]/u.test(email) || local.startsWith('.') || local.endsWith('.') || local.includes('..') ||
      /[(),:;<>"\\[\]]/.test(local) ||
      !domain.split('.').every((part) => /^[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?$/u.test(part)) ||
      !/\.([\p{L}]{2,}|xn--[a-z0-9-]+)$/iu.test(domain)) return 'Email không đúng định dạng'
}

const byteLength = (value: string) => new TextEncoder().encode(value).length

export function passwordError(value: string, rejectBlank = true): string | undefined {
  const bytes = byteLength(value)
  if (!value || (rejectBlank && !value.trim())) return 'Nhập mật khẩu'
  if (value.includes('\0') || /\p{Cs}/u.test(value)) return 'Mật khẩu chứa ký tự không hợp lệ'
  if (bytes < 8) return 'Mật khẩu cần ít nhất 8 byte'
  if (bytes > 72) return 'Mật khẩu tối đa 72 byte'
}

export function parseNumber(value: string): number {
  // Giữ được cả chuỗi trình duyệt sẽ xóa trong input type=number (như "êf").
  return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) ? Number(value) : NaN
}

export function numberError(value: unknown, min?: number, max?: number, integer = true): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && (!integer || Number.isInteger(value)) &&
      (min === undefined || value >= min) && (max === undefined || value <= max)) return
  if (min !== undefined && max !== undefined) return `Phải là số ${integer ? 'nguyên ' : ''}từ ${min} đến ${max}`
  if (min !== undefined) return `Phải là số ${integer ? 'nguyên ' : ''}từ ${min} trở lên`
  if (max !== undefined) return `Phải là số ${integer ? 'nguyên ' : ''}không quá ${max}`
  return integer ? 'Phải là số nguyên' : 'Phải là số hữu hạn'
}

export const isSafeKey = (key: string) => key !== 'prototype' && !Object.hasOwn(Object.prototype, key)

export function isPageRoute(route: string): boolean {
  return route === '/' || (route.startsWith('/') && route.length <= LIMITS.pageRoute &&
    route.slice(1).split('/').every((part) => part !== '.' && part !== '..' &&
      /^(?:[A-Za-z0-9_.-]+|:[A-Za-z_][A-Za-z0-9_-]*)$/.test(part) && !/\s/.test(part)))
}
