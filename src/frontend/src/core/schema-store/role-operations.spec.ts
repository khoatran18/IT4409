import { inventorySample, schoolAdminSample, type ProjectSchema } from '@codeflow/schema'
import { describe, expect, it } from 'vitest'
import {
  addRole,
  effectivePermissions,
  moveRole,
  orderedRoles,
  removeRole,
  renameRole,
  roleNameError,
  setAllowSelfRegister,
  setPermission,
  setPermissions,
} from './role-operations'

const school = (): ProjectSchema => structuredClone(schoolAdminSample)
const inventory = (): ProjectSchema => structuredClone(inventorySample)

describe('role-operations', () => {
  it('orderedRoles: admin đầu, user cuối, role tùy chọn theo thứ tự khai báo', () => {
    expect(orderedRoles(school())).toEqual(['admin', 'user'])
    expect(orderedRoles(inventory())).toEqual(['admin', 'manager', 'user'])
    expect(orderedRoles({ ...school(), roles: ['user', 'a', 'admin', 'b'] })).toEqual(['admin', 'a', 'b', 'user'])
  })

  it('thêm role vào ngay trên user, bỏ qua tên sai hoặc trùng', () => {
    const p = addRole(addRole(school(), 'staff'), 'manager')
    expect(p.roles).toEqual(['admin', 'staff', 'manager', 'user'])
    const same = school()
    expect(addRole(same, 'Admin')).toBe(same)
    expect(addRole(same, 'USER')).toBe(same)
    expect(addRole(same, '1bad')).toBe(same)
    expect(addRole(same, '')).toBe(same)
    expect(roleNameError(p, 'Staff')).toContain('trùng')
    expect(roleNameError(p, 'staff', 'staff')).toBeNull()
    expect(roleNameError(p, 'a b')).toContain('chỉ gồm')
  })

  it('không xóa được admin và user', () => {
    const p = school()
    expect(removeRole(p, 'admin')).toBe(p)
    expect(removeRole(p, 'user')).toBe(p)
    expect(removeRole(p, 'khong-co')).toBe(p)
  })

  it('xóa role dọn permissions và requireRole của trang', () => {
    const p = inventory()
    const next = removeRole(p, 'manager')
    expect(next.roles).toEqual(['admin', 'user'])
    expect(next.permissions.Product).toEqual({ admin: 'CRUD', user: 'R' })
    expect(next.permissions.Supplier).toEqual({ admin: 'CRUD' })
    expect(next.pages.map((page) => page.requireRole)).toEqual([['admin', 'user'], ['admin'], ['admin'], ['admin']])
    expect(p.roles).toContain('manager')
  })

  it('đổi tên role cập nhật permissions và requireRole, giữ vị trí', () => {
    const p = addRole(inventory(), 'staff')
    const next = renameRole(p, 'manager', 'lead')
    expect(next.roles).toEqual(['admin', 'lead', 'staff', 'user'])
    expect(next.permissions.Product).toEqual({ admin: 'CRUD', lead: 'CRU', user: 'R' })
    expect(next.pages[0].requireRole).toEqual(['admin', 'lead', 'user'])
    expect(renameRole(p, 'manager', 'staff')).toBe(p)
    expect(renameRole(p, 'user', 'guest')).toBe(p)
    expect(renameRole(p, 'manager', 'manager')).toBe(p)
  })

  it('dời role trong nhóm tùy chọn, không vượt admin hay user', () => {
    const p = addRole(addRole(school(), 'a'), 'b')
    expect(moveRole(p, 'b', -1).roles).toEqual(['admin', 'b', 'a', 'user'])
    expect(moveRole(p, 'a', -1)).toBe(p)
    expect(moveRole(p, 'b', 1)).toBe(p)
    expect(moveRole(p, 'user', -1)).toBe(p)
  })

  it('quyền hiệu lực: admin luôn đủ, entity chưa khai báo dùng mặc định', () => {
    const p = inventory()
    expect(effectivePermissions(p, 'Product', 'admin')).toBe('CRUD')
    expect(effectivePermissions(p, 'Product', 'manager')).toBe('CRU')
    expect(effectivePermissions(p, 'Category', 'user')).toBe('R')
    expect(effectivePermissions(p, 'Category', 'manager')).toBe('')
    expect(effectivePermissions(p, 'Supplier', 'user')).toBe('')
  })

  it('bật/tắt quyền chuẩn hóa theo thứ tự CRUD và giữ quyền role khác', () => {
    let p = setPermission(inventory(), 'Product', 'user', 'D', true)
    p = setPermission(p, 'Product', 'user', 'C', true)
    expect(p.permissions.Product).toEqual({ admin: 'CRUD', manager: 'CRU', user: 'CRD' })
    p = setPermission(p, 'Product', 'user', 'R', false)
    p = setPermission(p, 'Product', 'user', 'D', false)
    expect(p.permissions.Product.user).toBe('C')
  })

  it('lần chỉnh đầu chốt quyền mặc định của entity chưa khai báo', () => {
    const p = setPermission(inventory(), 'Category', 'manager', 'R', true)
    expect(p.permissions.Category).toEqual({ admin: 'CRUD', user: 'R', manager: 'R' })
  })

  it('không đổi được quyền của admin, role hay entity không tồn tại', () => {
    const p = school()
    expect(setPermissions(p, 'Student', 'admin', '')).toBe(p)
    expect(setPermissions(p, 'Student', 'ghost', 'R')).toBe(p)
    expect(setPermissions(p, 'Ghost', 'user', 'R')).toBe(p)
    expect(setPermissions(p, 'Student', 'user', 'DRXC').permissions.Student.user).toBe('CRD')
  })

  it('công tắc allowSelfRegister', () => {
    expect(setAllowSelfRegister(school(), true).auth.allowSelfRegister).toBe(true)
    expect(setAllowSelfRegister(inventory(), false).auth.allowSelfRegister).toBe(false)
  })
})
