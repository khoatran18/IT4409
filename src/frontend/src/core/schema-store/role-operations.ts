// [CodeFlow · frontend Studio]
// Thao tác thuần trên role và bảng quyền CRUD cho tab Roles.

import type { ProjectSchema } from '@codeflow/schema'
import { isSafeKey, LIMITS } from '../../shared/validation'

/** Hai role luôn có: admin cao nhất, user thấp nhất; không xóa hay đổi tên được */
export const FIXED_ROLES = ['admin', 'user'] as const

export const PERMISSION_ACTIONS = ['C', 'R', 'U', 'D'] as const
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number]

/** Khớp luật của generator (schema-validator) */
const ROLE_PATTERN = /^[A-Za-z][A-Za-z0-9_-]*$/

/** Quyền mặc định của entity chưa khai báo ma trận (khớp DEFAULT_PERMISSIONS của generator) */
const DEFAULT_PERMISSIONS: Record<string, string> = { admin: 'CRUD', user: 'R' }

const isFixed = (role: string) => (FIXED_ROLES as readonly string[]).includes(role)

/** Thứ bậc từ cao xuống thấp: admin, các role tùy chọn theo thứ tự khai báo, user */
export function orderedRoles(project: ProjectSchema): string[] {
  const custom = [...new Set(project.roles.filter((r) => !isFixed(r)))]
  return ['admin', ...custom, 'user']
}

/** Lỗi của tên role, `null` nếu hợp lệ; `ignore` là tên đang sửa để không tính trùng với chính nó */
export function roleNameError(project: ProjectSchema, name: string, ignore?: string): string | null {
  if (name === '') return 'Tên role không được để trống'
  if (name.length > LIMITS.identifier) return `Tên role tối đa ${LIMITS.identifier} ký tự`
  if (!isSafeKey(name)) return 'Tên role này dành riêng cho hệ thống'
  if (!ROLE_PATTERN.test(name) || /\s/.test(name)) return "Tên role chỉ gồm chữ, số, '_' hoặc '-' và bắt đầu bằng chữ"
  const taken = orderedRoles(project).some((r) => r !== ignore && r.toLowerCase() === name.toLowerCase())
  return taken ? `Role "${name}" bị trùng` : null
}

function withRoles(project: ProjectSchema, custom: string[]): ProjectSchema {
  return { ...project, roles: ['admin', ...custom, 'user'] }
}

function customRoles(project: ProjectSchema): string[] {
  return orderedRoles(project).filter((r) => !isFixed(r))
}

/** Thêm role vào cuối nhóm tùy chọn (ngay trên user); tên không hợp lệ thì giữ nguyên project. */
export function addRole(project: ProjectSchema, name: string): ProjectSchema {
  if (roleNameError(project, name)) return project
  return withRoles(project, [...customRoles(project), name])
}

function mapRoleKey<T>(record: Record<string, T>, fn: (role: string, value: T) => [string, T] | null): Record<string, T> {
  return Object.fromEntries(
    Object.entries(record).flatMap(([key, value]) => {
      const entry = fn(key, value)
      return entry ? [entry] : []
    }),
  )
}

/** Xóa role tùy chọn và dọn tham chiếu ở `permissions` và `requireRole` của các trang. */
export function removeRole(project: ProjectSchema, role: string): ProjectSchema {
  if (isFixed(role) || !project.roles.includes(role)) return project
  const next = withRoles(project, customRoles(project).filter((r) => r !== role))
  return {
    ...next,
    permissions: mapRoleKey(project.permissions, (entity, byRole) => [
      entity,
      mapRoleKey(byRole, (key, perms) => (key === role ? null : [key, perms])),
    ]),
    pages: project.pages.map((page) => ({ ...page, requireRole: page.requireRole.filter((r) => r !== role) })),
  }
}

/** Đổi tên role tùy chọn và cập nhật `permissions`, `requireRole`; giữ nguyên vị trí trong thứ bậc. */
export function renameRole(project: ProjectSchema, from: string, to: string): ProjectSchema {
  if (from === to || isFixed(from) || !project.roles.includes(from) || roleNameError(project, to, from)) return project
  const next = withRoles(project, customRoles(project).map((r) => (r === from ? to : r)))
  return {
    ...next,
    permissions: mapRoleKey(project.permissions, (entity, byRole) => [
      entity,
      mapRoleKey(byRole, (key, perms) => [key === from ? to : key, perms]),
    ]),
    pages: project.pages.map((page) => ({ ...page, requireRole: page.requireRole.map((r) => (r === from ? to : r)) })),
  }
}

/** Dời role tùy chọn lên (-1, cao hơn) hoặc xuống (+1, thấp hơn) trong thứ bậc. */
export function moveRole(project: ProjectSchema, role: string, delta: -1 | 1): ProjectSchema {
  const custom = customRoles(project)
  const from = custom.indexOf(role)
  const to = from + delta
  if (from === -1 || to < 0 || to >= custom.length) return project
  const next = [...custom]
  next.splice(to, 0, ...next.splice(from, 1))
  return withRoles(project, next)
}

/** Quyền hiệu lực ("CRUD" hoặc tập con) của role trên entity: admin luôn đủ, entity chưa khai báo dùng mặc định. */
export function effectivePermissions(project: ProjectSchema, entity: string, role: string): string {
  if (role === 'admin') return 'CRUD'
  return (project.permissions[entity] ?? DEFAULT_PERMISSIONS)[role] ?? ''
}

function formatPermissions(actions: Iterable<string>): string {
  const set = new Set(actions)
  return PERMISSION_ACTIONS.filter((a) => set.has(a)).join('')
}

/** Đặt toàn bộ quyền của một role trên một entity; chuỗi không hợp lệ được chuẩn hóa theo thứ tự CRUD. Admin không đổi được. */
export function setPermissions(project: ProjectSchema, entity: string, role: string, permissions: string): ProjectSchema {
  if (role === 'admin' || !project.entities.some((e) => e.name === entity) || !orderedRoles(project).includes(role)) return project
  // lần chỉnh đầu tiên chốt luôn quyền mặc định của các role khác để không mất khi khai báo ma trận
  const current = project.permissions[entity] ?? DEFAULT_PERMISSIONS
  return {
    ...project,
    permissions: { ...project.permissions, [entity]: { ...current, [role]: formatPermissions(permissions) } },
  }
}

/** Bật/tắt một hành động của role trên entity. */
export function setPermission(
  project: ProjectSchema,
  entity: string,
  role: string,
  action: PermissionAction,
  enabled: boolean,
): ProjectSchema {
  const actions = new Set(effectivePermissions(project, entity, role))
  if (enabled) actions.add(action)
  else actions.delete(action)
  return setPermissions(project, entity, role, formatPermissions(actions))
}

export function setAllowSelfRegister(project: ProjectSchema, allowSelfRegister: boolean): ProjectSchema {
  return { ...project, auth: { ...project.auth, allowSelfRegister } }
}
