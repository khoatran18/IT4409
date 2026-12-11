# Studio backend

NestJS + Prisma (PostgreSQL) + Redis. Gồm API của Studio (`/api/v1`) và **generator** sinh UserApp.

## Chạy

Xem README ở thư mục gốc. Biến môi trường: `src/backend/.env.example`.

## Mô-đun

| Thư mục | Việc |
|---|---|
| `src/modules/auth`, `users` | Đăng ký, đăng nhập, refresh token xoay vòng |
| `src/modules/projects` | CRUD project, khóa lạc quan `version`, quyền `view`/`edit` |
| `src/modules/workspaces`, `grants`, `audit` | Workspace, cấp quyền theo project (`canGrant` ở `src/common/policies`), nhật ký |
| `src/modules/generate` | `validate`, `generate` (zip) và `code` (xem trước file) |
| `src/schema-validator` | Kiểm tra nghiệp vụ trên Project Schema, danh sách component |
| `src/generator` | Pipeline validate, normalize, context, render, format, zip; `db-profiles` cho PostgreSQL và MySQL |
| `src/templates` | Template Handlebars của UserApp: `backend/`, `frontend/`, `root/` |
| `src/common` | Guard (JWT, role, rate limit), filter lỗi, interceptor, policy |

Middleware theo thứ tự: logger, rate limit (Redis), JWT, role. Lỗi theo `docs/design/03_api_contract.md`.

## Thêm component mới cho UserApp

1. Khai báo ở `src/frontend/src/core/registry/components.ts` (props, events, template).
2. Thêm một dòng vào `COMPONENT_REGISTRY` ở `src/schema-validator/component-registry.ts` (prop bắt buộc, default).
3. Viết template `src/templates/frontend/src/components/<Tên>.tsx.hbs` và thêm tên vào `FRONTEND_COMPONENTS` ở `src/generator/helpers/jsx.ts` (thiếu bước này, component sinh ra `Unsupported`). Trong template `.tsx.hbs`, viết `style={ { … } }` (có khoảng trắng) hoặc khai báo hằng ngoài JSX, vì `{{` là cú pháp Handlebars.
4. Thêm renderer cho preview (`registerRenderer`) ở `src/frontend/src/core/renderer`.

## Migration

```bash
pnpm --filter backend prisma:migrate     # tạo migration mới khi sửa prisma/schema.prisma
pnpm --filter backend prisma:deploy      # áp migration
```

## Kiểm thử

| Lệnh | Cần |
|---|---|
| `pnpm --filter backend test` | không |
| `pnpm --filter backend test:e2e` | postgres + redis (`pnpm dev:infra`); chạy tuần tự vì dùng chung Redis |
| `pnpm --filter backend test:templates-fe` | mạng (npm install) |
| `pnpm --filter backend test:generated` | docker, mạng |
| `RUN_COMPOSE=1 pnpm --filter backend test:generated:compose` | docker, mạng, vài phút |

Cập nhật snapshot của generator sau khi sửa template: `pnpm --filter backend test src/generator -u`, rồi xem lại diff.

## Workflow trong app sinh ra

`src/generator/helpers/workflow.ts` biên dịch đồ thị workflow thành code. File `src/templates/frontend/src/workflows/runtime.ts.raw` (đuôi `.raw`: chép nguyên văn, không qua Handlebars và không bị `tsc` của Studio biên dịch) phải giống hệt `src/schema/src/workflow-runtime.ts`; `src/generator/runtime-sync.spec.ts` báo lỗi nếu lệch.
