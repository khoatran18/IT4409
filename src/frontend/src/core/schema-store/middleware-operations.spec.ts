import { createEmptyProject } from '@codeflow/schema'
import { describe, expect, it } from 'vitest'
import {
  addCorsOrigin,
  middlewareIssues,
  middlewareOf,
  originError,
  patchMiddleware,
  removeCorsOrigin,
  resetMiddleware,
  setMiddlewareNumber,
} from './middleware-operations'

const empty = () => createEmptyProject('x')

describe('middleware-operations', () => {
  it('project cũ chưa có cấu hình dùng mặc định', () => {
    const m = middlewareOf(empty())
    expect(m.rateLimit).toEqual({ enabled: true, perMinute: 100, loginPerMinute: 10 })
    expect(m.loginLockout).toEqual({ enabled: true, maxAttempts: 5, lockMinutes: 15 })
    expect(m.cors).toEqual({ enabled: false, origins: [] })
    expect(m.session).toEqual({ accessTtl: '15m', refreshTtl: '7d' })
  })

  it('bật/tắt một nhóm không ảnh hưởng nhóm khác', () => {
    const p = patchMiddleware(empty(), 'logger', { enabled: false })
    expect(middlewareOf(p).logger.enabled).toBe(false)
    expect(middlewareOf(p).securityHeaders.enabled).toBe(true)
    expect(middlewareOf(patchMiddleware(p, 'rateLimit', { enabled: false })).logger.enabled).toBe(false)
  })

  it('ô số được làm tròn và kẹp trong khoảng cho phép', () => {
    expect(middlewareOf(setMiddlewareNumber(empty(), 'rateLimit', 'perMinute', 5)).rateLimit.perMinute).toBe(10)
    expect(middlewareOf(setMiddlewareNumber(empty(), 'rateLimit', 'perMinute', 1e9)).rateLimit.perMinute).toBe(100000)
    expect(middlewareOf(setMiddlewareNumber(empty(), 'loginLockout', 'maxAttempts', 7.6)).loginLockout.maxAttempts).toBe(8)
    expect(middlewareOf(setMiddlewareNumber(empty(), 'loginLockout', 'lockMinutes', 0)).loginLockout.lockMinutes).toBe(1)
    const p = empty()
    expect(setMiddlewareNumber(p, 'rateLimit', 'perMinute', Number.NaN)).toBe(p)
  })

  it('thời hạn token sai định dạng bị bỏ qua', () => {
    const p = empty()
    expect(patchMiddleware(p, 'session', { accessTtl: '15 phút' })).toBe(p)
    expect(middlewareOf(patchMiddleware(p, 'session', { accessTtl: '1h' })).session).toEqual({ accessTtl: '1h', refreshTtl: '7d' })
  })

  it('origin CORS: kiểm tra định dạng, trùng, thêm và xóa', () => {
    let p = patchMiddleware(empty(), 'cors', { enabled: true })
    expect(originError(p, '')).toMatch(/trống/)
    expect(originError(p, '*')).toMatch(/Dạng/)
    expect(originError(p, 'https://a.com/')).toMatch(/Dạng/)
    expect(addCorsOrigin(p, 'abc')).toBe(p)
    p = addCorsOrigin(p, 'https://app.example.com')
    p = addCorsOrigin(p, 'http://localhost:5173')
    expect(middlewareOf(p).cors.origins).toEqual(['https://app.example.com', 'http://localhost:5173'])
    expect(originError(p, 'https://app.example.com')).toMatch(/đã có/)
    p = removeCorsOrigin(p, 'https://app.example.com')
    expect(middlewareOf(p).cors.origins).toEqual(['http://localhost:5173'])
  })

  it('cảnh báo khi bật CORS mà chưa có origin', () => {
    const p = patchMiddleware(empty(), 'cors', { enabled: true })
    expect(middlewareIssues(p)).toHaveLength(1)
    expect(middlewareIssues(addCorsOrigin(p, 'https://a.com'))).toEqual([])
    expect(middlewareIssues(empty())).toEqual([])
  })

  it('reset xóa cấu hình', () => {
    const p = patchMiddleware(empty(), 'logger', { enabled: false })
    expect(resetMiddleware(p).middleware).toBeUndefined()
  })
})
