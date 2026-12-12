# Build context = thư mục gốc repo (cần pnpm workspace và @codeflow/schema):
#   docker build -f src/backend/Dockerfile -t codeflow-backend .
FROM node:24-slim
# Prisma (schema engine) cần OpenSSL, image slim không có sẵn
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@12.14.0
WORKDIR /app

# Chép manifest trước để tận dụng cache của lớp cài dependency
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY src/schema/package.json src/schema/
COPY src/backend/package.json src/backend/
COPY src/frontend/package.json src/frontend/
# prisma, @nestjs/cli, typescript nằm ở devDependencies và cần cho bước build lẫn `migrate deploy`
RUN pnpm install --frozen-lockfile --prod=false

COPY src/schema src/schema
COPY src/backend src/backend
RUN pnpm --filter @codeflow/schema build && pnpm --filter backend build

WORKDIR /app/src/backend
ENV PORT=3000
EXPOSE 3000

# Migrate rồi (tùy chọn) seed dữ liệu mock rồi chạy server. SEED_ON_START=true để nạp tài khoản dev.
CMD ["sh", "-c", "npx prisma migrate deploy && if [ \"$SEED_ON_START\" = \"true\" ]; then node dist/seed; fi && node dist/main"]
