import { describe, expect, it } from 'vitest';
import { DEFAULT_MIDDLEWARE, resolveMiddleware, DEFAULT_THEME, resolveTheme, createEmptyProject, inventorySample, projectSchema, schoolAdminSample, shopSample } from './index';

describe('projectSchema', () => {
  it('chấp nhận schema mẫu', () => {
    expect(projectSchema.safeParse(schoolAdminSample).success).toBe(true);
    expect(projectSchema.safeParse(inventorySample).success).toBe(true);
  });

  it('điền default cho project rỗng', () => {
    const p = createEmptyProject('demo');
    expect(p.meta.database).toBe('postgres');
    expect(p.roles).toEqual(['admin', 'user']);
    expect(p.auth.allowSelfRegister).toBe(false);
  });

  it('từ chối kiểu field lạ', () => {
    const bad = structuredClone(schoolAdminSample) as any;
    bad.entities[0].fields[0].type = 'blob';
    expect(projectSchema.safeParse(bad).success).toBe(false);
  });

  it('từ chối chuỗi quyền sai thứ tự', () => {
    const bad = structuredClone(schoolAdminSample) as any;
    bad.permissions.Student.user = 'DR';
    expect(projectSchema.safeParse(bad).success).toBe(false);
  });
});

describe('quan hệ ref', () => {
  it('chấp nhận field ref có entity đích', () => {
    expect(projectSchema.safeParse(shopSample).success).toBe(true);
  });

  it('từ chối field ref thiếu entity', () => {
    const bad = structuredClone(shopSample) as any;
    delete bad.entities[1].fields[1].entity;
    expect(projectSchema.safeParse(bad).success).toBe(false);
  });
});

describe('theme', () => {
  it('project không có theme vẫn hợp lệ và resolveTheme trả mặc định', () => {
    expect(projectSchema.safeParse(createEmptyProject('x')).success).toBe(true)
    expect(resolveTheme(undefined)).toEqual(DEFAULT_THEME)
  })

  it('theme một phần được điền nốt, giá trị sai bị bỏ', () => {
    expect(resolveTheme({ accent: '#112233' })).toEqual({ accent: '#112233', radius: 6 })
    expect(resolveTheme({ accent: 'xanh', radius: 99 })).toEqual(DEFAULT_THEME)
  })

  it('schema từ chối mã màu và bo góc sai', () => {
    const base = createEmptyProject('x')
    expect(projectSchema.safeParse({ ...base, theme: { accent: '#12' } }).success).toBe(false)
    expect(projectSchema.safeParse({ ...base, theme: { radius: -1 } }).success).toBe(false)
  })
})

describe('middleware', () => {
  it('project cũ không có middleware vẫn hợp lệ và resolve ra mặc định', () => {
    expect(projectSchema.safeParse(createEmptyProject('x')).success).toBe(true)
    expect(resolveMiddleware(undefined)).toEqual(DEFAULT_MIDDLEWARE)
  })

  it('điền nốt phần thiếu và không làm đổi hằng mặc định', () => {
    const m = resolveMiddleware({ rateLimit: { perMinute: 250 }, cors: { enabled: true, origins: ['https://a.com'] } })
    expect(m.rateLimit).toEqual({ enabled: true, perMinute: 250, loginPerMinute: 10 })
    expect(m.cors).toEqual({ enabled: true, origins: ['https://a.com'] })
    expect(m.logger.enabled).toBe(true)
    expect(DEFAULT_MIDDLEWARE.cors.origins).toEqual([])
  })

  it('nhóm sai giá trị bị bỏ, nhóm khác vẫn giữ', () => {
    const m = resolveMiddleware({ rateLimit: { perMinute: 1 }, loginLockout: { maxAttempts: 9 } })
    expect(m.rateLimit.perMinute).toBe(100)
    expect(m.loginLockout.maxAttempts).toBe(9)
  })

  it('schema từ chối giá trị ngoài khoảng, origin sai và TTL sai', () => {
    const base = createEmptyProject('x')
    const bad = (middleware: unknown) => projectSchema.safeParse({ ...base, middleware }).success
    expect(bad({ rateLimit: { perMinute: 5 } })).toBe(false)
    expect(bad({ loginLockout: { maxAttempts: 2 } })).toBe(false)
    expect(bad({ cors: { origins: ['*'] } })).toBe(false)
    expect(bad({ cors: { origins: ['https://a.com/'] } })).toBe(false)
    expect(bad({ session: { accessTtl: '15 phút' } })).toBe(false)
    expect(bad({ session: { accessTtl: '1h', refreshTtl: '30d' }, cors: { origins: ['http://localhost:5173'] } })).toBe(true)
  })
})
