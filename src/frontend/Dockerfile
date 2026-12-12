# Build context = thư mục gốc repo:
#   docker build -f src/frontend/Dockerfile -t codeflow-frontend .
FROM node:24-slim AS build
RUN npm install -g pnpm@12.14.0
WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY src/schema/package.json src/schema/
COPY src/backend/package.json src/backend/
COPY src/frontend/package.json src/frontend/
RUN pnpm install --frozen-lockfile --prod=false

COPY src/schema src/schema
COPY src/frontend src/frontend
# workflow-parity.spec.ts của frontend import code generator ở backend và `tsc -b` biên dịch cả file test
COPY src/backend src/backend
# Mặc định gọi API cùng origin (/api/v1), nginx chuyển tiếp sang backend. Đổi nếu API ở domain khác.
ARG VITE_API_URL=/api/v1
ENV VITE_API_URL=$VITE_API_URL
RUN pnpm --filter @codeflow/schema build && pnpm --filter frontend build

FROM nginx:1.27-alpine
COPY src/frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/src/frontend/dist /usr/share/nginx/html
EXPOSE 80
