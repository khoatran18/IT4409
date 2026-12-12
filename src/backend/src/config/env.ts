// [CodeFlow · backend Studio]
// Khai báo và kiểm tra biến môi trường của Studio (DATABASE_URL, JWT_SECRET, CORS_ORIGIN...).
// Thiếu hoặc sai thì dừng khi khởi động.

import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET cần ít nhất 32 ký tự'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),
  RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(100),
  LOGIN_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(10),
  GENERATE_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(10),
  CORS_ORIGIN: z
    .string()
    .refine((value) => {
      const url = URL.parse(value);
      return (
        url !== null &&
        ['http:', 'https:'].includes(url.protocol) &&
        url.origin === value
      );
    }, 'CORS_ORIGIN phải là địa chỉ HTTP(S), không có đường dẫn')
    .default('http://localhost:5173'),
  TRUST_PROXY: z
    .string()
    .refine(
      (value) => value.trim().toLowerCase() !== 'true',
      'TRUST_PROXY phải chỉ rõ số lớp proxy hoặc subnet tin cậy',
    )
    .default('false'),
});

export type Env = z.infer<typeof envSchema>;

/** "true"/"false", số lớp proxy, hoặc danh sách subnet theo cú pháp của Express */
export function parseTrustProxy(value: string): boolean | number | string {
  if (value === 'true') return true;
  if (value === 'false' || value === '') return false;
  return /^\d+$/.test(value) ? Number(value) : value;
}

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`Biến môi trường không hợp lệ: ${issues}`);
  }
  return result.data;
}

const UNIT_MS: Record<string, number> = {
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

export function durationToMs(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value);
  if (!match) throw new Error(`Thời hạn không hợp lệ: ${value}`);
  return Number(match[1]) * UNIT_MS[match[2]];
}
