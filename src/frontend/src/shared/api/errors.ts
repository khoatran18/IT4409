// [CodeFlow · frontend Studio]
// Đọc lỗi trả về từ backend Studio thành thông báo cho người dùng.

import { isAxiosError } from 'axios'

export interface ApiErrorBody {
  code: string
  message: string
  details?: { path: string; message: string }[]
}

export function getApiError(error: unknown): ApiErrorBody {
  if (!isAxiosError(error) || !error.response) return { code: 'NETWORK_ERROR', message: 'Không kết nối được máy chủ' }
  return readErrorBody(error.response.data)
}

export function readErrorBody(body: unknown): ApiErrorBody {
  const fallback = { code: 'UNKNOWN', message: 'Không thực hiện được yêu cầu' }
  if (typeof body !== 'object' || body === null || !('error' in body)) return fallback
  const error = body.error
  if (typeof error !== 'object' || error === null) return fallback
  const details = 'details' in error && Array.isArray(error.details) ? error.details.flatMap((issue: unknown) => {
    if (typeof issue !== 'object' || issue === null || !('path' in issue) || typeof issue.path !== 'string' ||
        !('message' in issue) || typeof issue.message !== 'string') return []
    return [{ path: issue.path.replace(/^body\./, ''), message: userMessage(issue.message, 'Kiểm tra lại mục này') }]
  }) : undefined
  return {
    code: 'code' in error && typeof error.code === 'string' ? error.code : fallback.code,
    message: 'message' in error && typeof error.message === 'string' ? userMessage(error.message) : fallback.message,
    details,
  }
}

/** Một số DTO cũ dùng câu mặc định tiếng Anh của bộ kiểm tra dữ liệu. */
export function userMessage(message: string | undefined, fallback = 'Dữ liệu không hợp lệ'): string {
  if (typeof message !== 'string') return fallback
  if (/must be an email/i.test(message)) return 'Email không đúng định dạng'
  if (/must be (?:longer|shorter) than or equal to (\d+) characters/i.test(message)) {
    const [, direction, count] = /must be (longer|shorter) than or equal to (\d+) characters/i.exec(message)!
    return `${direction.toLowerCase() === 'longer' ? 'Ít nhất' : 'Tối đa'} ${count} ký tự`
  }
  return /[À-ÿĂăĐđĨĩŨũƠơƯưẠ-ỹ]/u.test(message.replace(/"[^"]*"|'[^']*'/g, '')) && !/^\s*[{[]/.test(message) ? message : fallback
}

export function fieldApiError(error: ApiErrorBody | null, ...fields: string[]): string | undefined {
  const detail = Array.isArray(error?.details) && error.details.find((issue) => fields.includes(issue.path))
  return detail ? userMessage(detail.message, 'Kiểm tra lại mục này') : undefined
}

export function clearFieldApiError(error: ApiErrorBody | null, field: string): ApiErrorBody | null {
  const details = error?.details?.filter((issue) => issue.path !== field)
  return error && details?.length ? { ...error, details } : null
}
