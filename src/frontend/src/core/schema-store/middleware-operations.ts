// [CodeFlow · frontend Studio]
// Thao tác và khoảng giá trị cho cấu hình bảo mật của app sinh ra (CORS, giới hạn request, khóa
// đăng nhập, thời hạn token) cho tab Bảo mật.

import { middlewareSchema, resolveMiddleware, type ProjectSchema, type ResolvedMiddleware } from '@codeflow/schema'

export type MiddlewareKey = keyof ResolvedMiddleware

/** Khoảng giá trị cho phép của các ô số (khớp middlewareSchema) */
export const MIDDLEWARE_RANGES = {
  perMinute: { min: 10, max: 100000 },
  loginPerMinute: { min: 1, max: 1000 },
  maxAttempts: { min: 3, max: 20 },
  lockMinutes: { min: 1, max: 1440 },
} as const

export type RangeKey = keyof typeof MIDDLEWARE_RANGES

/** Thời hạn token có sẵn để chọn */
export const ACCESS_TTL_OPTIONS = ['5m', '15m', '30m', '1h', '2h'] as const
export const REFRESH_TTL_OPTIONS = ['1d', '7d', '14d', '30d'] as const


/** Cấu hình middleware đầy đủ (project cũ chưa có thì dùng mặc định). */
export function middlewareOf(project: ProjectSchema): ResolvedMiddleware {
  return resolveMiddleware(project.middleware)
}

/** Ghi đè một nhóm cấu hình; giá trị không hợp lệ thì giữ nguyên project. */
export function patchMiddleware<K extends MiddlewareKey>(
  project: ProjectSchema,
  key: K,
  patch: Partial<ResolvedMiddleware[K]>,
): ProjectSchema {
  const current = middlewareOf(project)
  const next = { ...current[key], ...patch }
  if (!middlewareSchema.shape[key].safeParse(next).success) return project
  return { ...project, middleware: { ...project.middleware, [key]: next } }
}

/** Đặt một ô số, làm tròn và kẹp trong khoảng cho phép; không phải số thì giữ nguyên project. */
export function setMiddlewareNumber(
  project: ProjectSchema,
  key: MiddlewareKey,
  field: RangeKey,
  value: number,
): ProjectSchema {
  if (!Number.isFinite(value)) return project
  const { min, max } = MIDDLEWARE_RANGES[field]
  const clamped = Math.min(max, Math.max(min, Math.round(value)))
  return patchMiddleware(project, key, { [field]: clamped } as Partial<ResolvedMiddleware[typeof key]>)
}

export function validOrigin(value: string): boolean {
  try {
    const url = new URL(value)
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.origin === value &&
      url.hostname.split('.').every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))
  } catch {
    return false
  }
}

/** Lỗi của origin CORS, `null` nếu hợp lệ. */
export function originError(project: ProjectSchema, value: string): string | null {
  if (value === '') return 'Origin không được để trống'
  const { origins } = middlewareOf(project).cors
  if (origins.includes(value)) return `Origin "${value}" đã có`
  const { success, error } = middlewareSchema.shape.cors.safeParse({ origins: [...origins, value] })
  if (!success && error.issues[0]?.code === 'too_big') return 'Tối đa 10 địa chỉ'
  if (!success || !validOrigin(value)) return 'Dạng https://ten-mien hoặc http://localhost:5173, không có / cuối'
  return null
}

export function addCorsOrigin(project: ProjectSchema, origin: string): ProjectSchema {
  if (originError(project, origin) !== null) return project
  return patchMiddleware(project, 'cors', { origins: [...middlewareOf(project).cors.origins, origin] })
}

export function removeCorsOrigin(project: ProjectSchema, origin: string): ProjectSchema {
  return patchMiddleware(project, 'cors', { origins: middlewareOf(project).cors.origins.filter((o) => o !== origin) })
}

export function resetMiddleware(project: ProjectSchema): ProjectSchema {
  const next = { ...project }
  delete next.middleware
  return next
}

/** Cảnh báo cấu hình (không chặn lưu): CORS bật mà chưa có origin thì generate sẽ báo lỗi. */
export function middlewareIssues(project: ProjectSchema): string[] {
  const { cors } = middlewareOf(project)
  return cors.enabled && cors.origins.length === 0 ? ['Bật CORS cần ít nhất một origin được phép'] : []
}
