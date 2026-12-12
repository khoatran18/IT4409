// [CodeFlow · backend Studio · bộ sinh code (tạo ra UserApp)]
// Profile Postgres cho app sinh ra: image, driver pg, ánh xạ kiểu field sang kiểu Prisma, khối
// compose.

import type { DbProfile } from './types';

export const postgres: DbProfile = {
  id: 'postgres',
  prismaProvider: 'postgresql',
  defaultPort: 5432,
  image: 'postgres:16',
  databaseUrl: (env) =>
    `postgresql://${env.user}:${env.password}@${env.host}:${env.port}/${env.name}`,
  composeService: (env) => `  db:
    image: postgres:16
    environment:
      POSTGRES_DB: ${env.name}
      POSTGRES_USER: ${env.user}
      POSTGRES_PASSWORD: ${env.password}
    ports:
      - "127.0.0.1:\${DB_PORT:-15437}:5432"
    volumes:
      - db_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${env.user} -d ${env.name}"]
      interval: 5s
      timeout: 5s
      retries: 10
`,
  typeMap: {
    string: 'String',
    text: 'String',
    number: 'Float',
    boolean: 'Boolean',
    date: 'DateTime',
    enum: 'String',
    ref: 'String',
  },
  driver: {
    importLine: "import { PrismaPg } from '@prisma/adapter-pg';",
    adapter: 'new PrismaPg({ connectionString: env.DATABASE_URL })',
    dependencies: { '@prisma/adapter-pg': '^7.10.0', pg: '^8.16.0' },
    devDependencies: { '@types/pg': '^8.15.0' },
  },
  envDefaults: { DB_PORT: '15437' },
};
