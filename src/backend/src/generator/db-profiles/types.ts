// [CodeFlow · backend Studio · bộ sinh code (tạo ra UserApp)]
// Kiểu của profile DB: image, driver, kiểu dữ liệu Prisma, cấu hình compose.

import type { Database, FieldType } from '@codeflow/schema';

/** Giá trị đã là biểu thức compose/shell (vd `${DB_USER:-app}`), không phải giá trị thật. */
export interface DbEnv {
  host: string;
  port: string;
  name: string;
  user: string;
  password: string;
}

/** Driver adapter của Prisma 7: mỗi loại DB cần một gói riêng */
export interface DbDriver {
  /** Câu import trong `lib/prisma.ts` */
  importLine: string;
  /** Biểu thức tạo adapter từ `env.DATABASE_URL` */
  adapter: string;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
}

export interface DbProfile {
  id: Database;
  prismaProvider: 'postgresql' | 'mysql';
  defaultPort: number;
  image: string;
  databaseUrl(env: DbEnv): string;
  /** Đoạn service `db:` đã thụt lề 2 ký tự, gồm volume và healthcheck */
  composeService(env: DbEnv): string;
  /** Kiểu Prisma, kèm attribute nếu cần (vd `String @db.Text`) */
  typeMap: Record<FieldType, string>;
  driver: DbDriver;
  /** Biến môi trường riêng của loại DB, ghi vào .env.example */
  envDefaults: Record<string, string>;
}
