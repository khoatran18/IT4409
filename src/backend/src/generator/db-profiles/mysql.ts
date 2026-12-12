// [CodeFlow · backend Studio · bộ sinh code (tạo ra UserApp)]
// Profile MySQL cho app sinh ra: image, driver mariadb, utf8mb4, ánh xạ kiểu, khối compose.

import type { DbProfile } from './types';

export const mysql: DbProfile = {
  id: 'mysql',
  prismaProvider: 'mysql',
  defaultPort: 3306,
  image: 'mysql:8',
  databaseUrl: (env) =>
    `mysql://${env.user}:${env.password}@${env.host}:${env.port}/${env.name}`,
  // Healthcheck dùng -h 127.0.0.1: server tạm lúc khởi tạo image không mở TCP, nên chỉ báo healthy khi server thật đã lên
  composeService: (env) => `  db:
    image: mysql:8
    # utf8mb4 để lưu đủ tiếng Việt và emoji; unicode_ci so sánh và tìm kiếm không phân biệt dấu, hoa thường
    command: ["--character-set-server=utf8mb4", "--collation-server=utf8mb4_unicode_ci"]
    environment:
      MYSQL_DATABASE: ${env.name}
      MYSQL_USER: ${env.user}
      MYSQL_PASSWORD: ${env.password}
      MYSQL_RANDOM_ROOT_PASSWORD: "yes"
    ports:
      - "127.0.0.1:\${DB_PORT:-13437}:3306"
    volumes:
      - db_data:/var/lib/mysql
    healthcheck:
      test: ["CMD-SHELL", "mysqladmin ping -h 127.0.0.1 -u$$MYSQL_USER -p$$MYSQL_PASSWORD --silent"]
      interval: 5s
      timeout: 5s
      retries: 20
`,
  // Cột unique/index của MySQL cần độ dài giới hạn nên string và enum là VARCHAR(255)
  typeMap: {
    string: 'String @db.VarChar(255)',
    text: 'String @db.MediumText',
    number: 'Float',
    boolean: 'Boolean',
    date: 'DateTime',
    enum: 'String @db.VarChar(255)',
    ref: 'String',
  },
  driver: {
    importLine: "import { PrismaMariaDb } from '@prisma/adapter-mariadb';",
    adapter: 'new PrismaMariaDb(env.DATABASE_URL)',
    dependencies: { '@prisma/adapter-mariadb': '^7.10.0' },
    devDependencies: {},
  },
  envDefaults: { DB_PORT: '13437' },
};
