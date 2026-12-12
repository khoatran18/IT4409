# Hệ thống tự động sinh mã nguồn từ kéo thả và workflow (Codeflow Studio)

Học phần: Công nghệ Web và dịch vụ trực tuyến · Giảng viên hướng dẫn: thầy Đỗ Bá Lâm · Hà Nội - 2026

> Các sơ đồ nằm ở `docs/puml/*.puml` (PlantUML). Mỗi mục "Hình" bên dưới trỏ tới đúng file nguồn.
> Xuất ảnh: `plantuml -tpng docs/puml/*.puml` (include `_style.iuml` dùng chung).

---

## Phân công và mức độ đóng góp

| STT | Họ và tên | Công việc phụ trách | Đóng góp |
|---|---|---|---|
| 1 | Trần Minh Khoa (20235121) | • Package schema Zod, Project Schema, `TemplateContext` và schema mẫu; workspace pnpm, Docker Compose PostgreSQL/Redis, script gốc.<br>• Backend Studio NestJS: auth/JWT/refresh, users, project CRUD khóa `version`, workspace, thành viên, grants, policy và audit.<br>• Middleware: logger, Redis rate limit, JWT/roles guard, error filter, interceptor dữ liệu và `TRUST_PROXY`.<br>• Validator/generator: các mã lỗi schema, luật `ref`, pipeline render/Prettier/ZIP, adapter PostgreSQL/MySQL, secrets và EOL.<br>• Template backend Express 5/Prisma 7/Zod: CRUD, auth/RBAC, quan hệ, tìm kiếm/thống kê, seed, Docker và README.<br>• Trang quản trị Studio; E2E PostgreSQL/MySQL, tài liệu, CI/CD và deployment. | 50% |
| 2 | Manh | • Core editor: component registry, Zustand store và operations cho node, page, workflow.<br>• UI editor: canvas dnd-kit kéo thả/lồng container, Grid, di chuyển/xóa, palette, properties, page và route.<br>• Workflow editor React Flow, chọn field cho Stat và cấu hình bộ lọc.<br>• Renderer/preview: dữ liệu mẫu, mô phỏng workflow, binding field/ref/Stat và lọc cột.<br>• Template frontend Vite: router, auth/layout, trang CRUD, 11 component, runtime, styles, Docker và Nginx.<br>• Sinh JSX/workflow; kiểm thử template (4 schema), renderer/editor, kitchen-sink và README frontend. | 50% |
| | **Tổng mức đóng góp** | | **100%** |

---

## Lời cảm ơn

Trong quá trình thực hiện đề tài **Hệ thống tự động sinh mã nguồn từ kéo thả và workflow** thuộc học phần *Công nghệ Web và dịch vụ trực tuyến*, nhóm chúng em đã có cơ hội tìm hiểu cách kết hợp giao diện trực quan, mô hình workflow và kỹ thuật sinh mã nguồn để hỗ trợ xây dựng ứng dụng.

Nhóm xin chân thành cảm ơn thầy Đỗ Bá Lâm, giảng viên hướng dẫn học phần, đã giảng dạy, định hướng và góp ý cho nhóm trong quá trình thực hiện đề tài. Những hướng dẫn của thầy giúp nhóm hoàn thiện cách tiếp cận từ phân tích yêu cầu, thiết kế hệ thống đến triển khai sản phẩm.

Nhóm cũng xin cảm ơn các thành viên đã phối hợp trong quá trình nghiên cứu, xây dựng, kiểm thử và hoàn thiện báo cáo. Nhóm mong nhận được góp ý của thầy để tiếp tục cải thiện sản phẩm.

*Nhóm thực hiện đề tài*

---

## 1. Giới thiệu

### 1.1. Bài toán
Xây dựng một ứng dụng quản trị dữ liệu thường lặp lại cùng một khuôn: bảng CSDL, API CRUD, đăng nhập, phân quyền, giao diện danh sách/biểu mẫu. **Codeflow Studio** là hệ thống *no-code*: người dùng khai báo dữ liệu, kéo thả giao diện và vẽ workflow, hệ thống **sinh ra mã nguồn hoàn chỉnh** (frontend + backend + Docker) để chạy ngay bằng `docker compose up`.

Thuật ngữ:
- **Studio**: hệ thống no-code (editor + API quản lý project + bộ sinh mã).
- **UserApp**: ứng dụng được sinh ra.
- **Project Schema**: tài liệu JSON mô tả toàn bộ UserApp (entity, role, quyền, trang, workflow); là hợp đồng duy nhất giữa editor và generator.

### 1.2. Phạm vi chức năng
| Nhóm | Chức năng |
|---|---|
| Studio | Đăng ký/đăng nhập (JWT + refresh xoay vòng; tự đăng ký luôn là `user`, admin tạo tài khoản cho mọi role); CRUD project với khóa lạc quan `version`; workspace và thành viên; cấp quyền `view`/`edit` theo project kèm audit log |
| Editor | Kéo thả 13 component (lồng container, Grid, Stat, Chart), Properties dựng từ registry, quản lý trang/route, workflow editor (8 loại node, gồm Confirm, Set variable, Delay, For each), Preview bằng dữ liệu mẫu; chỉnh giao diện (màu nhấn, bo góc) và middleware của app sinh ra |
| Generator | Validate schema → sinh backend + frontend + Docker → ZIP; xem trước code; PostgreSQL và MySQL |
| UserApp | CRUD theo entity, đăng nhập, RBAC theo ma trận C/R/U/D, owner-only, quan hệ 1-n, lọc cột, thống kê (`Stat`) và biểu đồ (`Chart`), workflow chạy thật, hook server (`afterCreate/Update/Delete`), quản lý người dùng |

### 1.3. Công nghệ
| Lớp | Công nghệ |
|---|---|
| Hợp đồng | TypeScript, Zod, tsup (`src/schema`) |
| Studio backend | NestJS, Prisma 7, PostgreSQL 16, Redis 7 (rate limit), JWT |
| Generator | Handlebars, Prettier, fflate (ZIP) |
| Studio frontend | React, Vite, React Router, Zustand, dnd-kit, React Flow (`@xyflow/react`), Vitest |
| UserApp sinh ra | Express 5, Prisma 7 (adapter Postgres/MariaDB), Zod, React, Nginx, Docker Compose |
| Kiểm thử | Jest (unit, snapshot, e2e), Vitest |

---

## 2. Phân tích yêu cầu

### 2.1. Tác nhân và use case
Ba role của Studio theo thứ bậc `admin > staff > user`; UserApp có `admin`, các role tùy chọn và `user`.

*Hình 2.1 – Use case: `docs/puml/01_use_case.puml`*

### 2.2. Yêu cầu phi chức năng
| Yêu cầu | Cách đáp ứng |
|---|---|
| Đầu ra xác định, kiểm thử được | `pack()` sắp xếp file theo path; test snapshot |
| An toàn khi sinh mã | Giá trị người dùng đi qua `JSON.stringify` / helper `json`; tên thẻ JSX và `op`/`kind` của workflow chỉ nhận từ danh sách cố định; Zod giới hạn tên ở dạng identifier |
| Bảo mật bí mật | Secret sinh ngẫu nhiên mỗi lần Generate; tài khoản admin chỉ nằm trong ZIP, không ghi DB/log; "Xem code" dùng giá trị điền sẵn |
| Chịu lỗi hạ tầng | Rate limit Redis fail-open |
| Cập nhật đồng thời | Khóa lạc quan `version` (409 khi lệch) |

---

## 3. Thiết kế hệ thống

### 3.1. Kiến trúc tổng thể
Monorepo pnpm gồm 3 gói: `src/schema` (hợp đồng), `src/backend` (API + generator + template), `src/frontend` (editor). Cả backend và frontend cùng import Zod/type từ `@codeflow/schema`, nên Project Schema là nguồn sự thật duy nhất.

*Hình 3.1 – Kiến trúc tổng thể: `docs/puml/02_system_architecture.puml`*

### 3.2. Studio backend
Mỗi module NestJS đảm nhiệm một nhóm API dưới tiền tố `/api/v1`. Các lớp bảo vệ khai báo toàn cục (`APP_GUARD`) theo thứ tự: logger (middleware) → `RateLimitGuard` → `JwtAuthGuard` → `RolesGuard`; kết quả bọc `{data}` bởi interceptor, lỗi chuẩn hóa bởi `AllExceptionsFilter`.

| Module | Endpoint chính |
|---|---|
| auth | `POST /auth/register · login · refresh · logout`, `GET /auth/me` |
| projects | `GET/POST /projects`, `GET/PUT/DELETE /projects/:id` |
| generate | `POST /projects/:id/validate`, `GET /projects/:id/code`, `POST /projects/:id/generate` |
| users | `GET /users`, `POST /users` (chỉ admin, tạo tài khoản mọi role kể cả admin) |
| workspaces | `GET/POST /workspaces`, `GET/POST /workspaces/:id/members`, `DELETE …/members/:userId` |
| grants | `GET/POST /projects/:id/grants`, `DELETE …/grants/:userId`, `GET /projects/:id/audit` |

*Hình 3.2 – Module backend: `docs/puml/03_backend_modules.puml`*

### 3.3. Cơ sở dữ liệu Studio
7 bảng: `users`, `refresh_tokens`, `projects` (cột `schema` kiểu JSON + `version`), `workspaces`, `workspace_members`, `project_grants`, `audit_logs`. Bảng `audit_logs` cố ý **không có khóa ngoại** để nhật ký còn nguyên sau khi xóa project hoặc user.

*Hình 3.3 – ER: `docs/puml/04_er_studio.puml`*

### 3.4. Project Schema
Cấu trúc gồm `meta`, `theme`, `middleware` (tên, version, database), `entities` (field kiểu `string/text/number/boolean/date/enum/ref`), `roles`, `permissions[entity][role]` dạng chuỗi `C?R?U?D?`, `pages` (cây component) và `workflows` (node + cạnh); entity có `hooks`, page có `events.onLoad`.

*Hình 3.4 – Lớp Project Schema: `docs/puml/05_project_schema_class.puml`*

### 3.5. Bộ sinh mã (Generator)
Pipeline 6 bước: `validate → normalize → buildContext → render → formatFiles → pack` (+ `toZip`). `DbProfile` (Strategy + Registry) gói mọi khác biệt giữa PostgreSQL và MySQL (kiểu Prisma, image, healthcheck, driver adapter). Template đặt tên `__entity__` / `__page__` để lặp theo entity/page; file `.hbs` render ra rỗng thì bị bỏ.

*Hình 3.5 – Pipeline: `docs/puml/06_generator_pipeline.puml`*

### 3.6. Luồng Generate
*Hình 3.6 – Sequence Generate: `docs/puml/07_seq_generate.puml`*

### 3.7. Xác thực và phân quyền
Access token là JWT; refresh token là chuỗi ngẫu nhiên, DB chỉ lưu hash SHA-256, dùng một lần (xoay vòng).

*Hình 3.7 – Sequence xác thực: `docs/puml/08_seq_auth.puml`*

Quyền project = `effectiveAccess` (admin và chủ sở hữu là `edit`, người khác theo grant). Hàm thuần `canGrant` kiểm tra năm điều kiện từ chối (người cấp là `user`, role không thấp hơn, mức cao hơn mức mình có, `edit` cho `user`, cấp cho chủ project); cấp/đổi/thu hồi ghi audit trong cùng transaction.

*Hình 3.8 – Quy tắc cấp quyền: `docs/puml/09_grant_policy.puml`*

### 3.8. Studio frontend (editor)
`core/registry` định nghĩa component và node workflow; `core/schema-store` giữ Project Schema bằng Zustand với các hàm thuần (`operations`, `page-operations`, `workflow-operations`) nên dễ kiểm thử; `core/renderer` vẽ Preview và mô phỏng workflow; `features/*` là giao diện (đăng nhập, project, Entity editor, Roles, Generate, Xem code, Workspace, Chia sẻ, Giao diện, Bảo mật, editor, workflow). Studio có giao diện sáng/tối (bảng màu "Ember").

*Hình 3.9 – Cấu trúc editor: `docs/puml/10_frontend_editor.puml`*

### 3.9. Workflow
Workflow bị ràng buộc là **cây** (đúng một node bắt đầu, không vòng, condition có hai nhánh) nên mỗi node biên dịch thành một khối lệnh nối tiếp, `condition` thành `if/else`, không cần máy trạng thái. Phần nội suy chuỗi, biến và bộ chặn bước nằm ở `workflow-runtime` trong `@codeflow/schema`, dùng chung cho Preview và code sinh ra (có test so khớp hai phía). Workflow gắn vào entity (`hooks`) chạy trên backend của UserApp và chỉ được dùng node `callApi`, `condition`, `setVariable`, `forEach`. Hàm `matches()` của code sinh ra là bản sao của `evaluateCondition` ở Preview, nên cùng workflow cho cùng kết quả ở cả hai nơi.

*Hình 3.10 – Biên dịch workflow: `docs/puml/11_workflow_compile.puml`*

### 3.10. UserApp sinh ra
Ba container: `db` → `backend` (healthcheck `/api/health`) → `frontend` (Nginx proxy `/api/`). Backend chạy `prisma db push` rồi `seed` (tạo admin khi bảng `users` trống, không ghi đè mật khẩu). Thứ tự middleware: logger → rateLimit → securityHeaders → cors → json → authenticate → authorize → validate → errorHandler.

*Hình 3.11 – Triển khai UserApp: `docs/puml/12_generated_app_deployment.puml`*
*Hình 3.12 – Một request CRUD của UserApp: `docs/puml/13_seq_userapp_crud.puml`*

---

## 4. Cài đặt

### 4.1. Cấu trúc thư mục
```
docker-compose.yml            Postgres + Redis cho Studio
src/schema/                   @codeflow/schema: Zod, TemplateContext, schema mẫu
src/backend/
  prisma/                     schema.prisma + migrations
  src/common/                 guards, filter, interceptor, middleware, policies
  src/modules/                auth, users, projects, generate, workspaces, grants, audit
  src/schema-validator/       validateProject + COMPONENT_REGISTRY
  src/generator/              pipeline, steps, helpers (jsx, workflow), db-profiles, secrets
  src/templates/              backend/ · frontend/ · root/  (Handlebars)
src/frontend/src/
  app/ · core/{registry,schema-store,renderer} · features/{auth,projects,design,workflow} · shared/
docs/                         process, puml, report
```

### 4.2. Chạy môi trường phát triển
```bash
pnpm install
docker compose up -d          # Postgres (cổng 5433) + Redis
pnpm --filter @codeflow/schema build
pnpm --filter backend prisma migrate deploy
pnpm --filter backend start:dev
pnpm --filter frontend dev
```

### 4.3. Điểm kỹ thuật đáng chú ý
- Prisma 7 bắt buộc driver adapter, nên `DbProfile` có thêm `driver` (import, biểu thức khởi tạo, dependency).
- MySQL: `string`/`enum` là `VARCHAR(255)` để đặt được unique/index, `text` là `MEDIUMTEXT`; validator cấm `unique` trên field `text`.
- File template `.tsx` đặt tên `.tsx.hbs`; JSX không được chứa `{{` thô (dùng hằng style) vì Handlebars hiểu là cú pháp.
- `ref` dùng cột `<tên>Id`, khóa ngoại `onDelete: Restrict`, API trả `<tên>: {id, label}`, xóa bản ghi còn tham chiếu trả 409.
- Owner-only: `ownerId` do server gán, mọi truy vấn đi qua `ownerScope(user)`, bản ghi của người khác trả 404.

---

## 5. Kiểm thử

| Loại | Phạm vi |
|---|---|
| Unit | generator, helpers (`jsx`, `workflow`, `case`), policy `canGrant`/`effectiveAccess`, thứ tự middleware, store/operations, registry, renderer, `run-workflow` |
| Snapshot | đầu ra của pipeline (`pipeline.spec.ts.snap`) |
| Kiểm thử template | sinh frontend bằng generator thật cho nhiều schema mẫu, `npm install`, `tsc --noEmit`, `vite build` |
| E2E (cần Docker) | sinh ZIP → giải nén → `docker compose up` → gọi API trên PostgreSQL và MySQL thật |
| Bảo mật | chuỗi độc hại đi qua generator, owner-only, 401/403/404, khóa tài khoản, refresh dùng lại |

Chạy: `pnpm test` (unit/snapshot), `pnpm --filter backend test:e2e`, `test:templates-fe`, `test:generated` (cần Docker).

---

## 6. Kết luận và hướng phát triển

**Kết quả.** Hệ thống cho phép đi từ khai báo dữ liệu, kéo thả giao diện và vẽ workflow tới một UserApp chạy được bằng Docker, có đăng nhập, phân quyền, quan hệ 1-n, lọc, thống kê, hỗ trợ PostgreSQL và MySQL.

**Hạn chế.** Chưa dùng bộ UI Tailwind/Mantine (thay bằng một stylesheet nhỏ); chưa có undo/redo, OAuth, trang Dashboard riêng; script `start.ps1`/`.bat` chưa chạy thử trên Windows; vị trí node workflow không lưu trong schema.

**Hướng phát triển.** Undo/redo cho editor; lưu bố cục node workflow; thêm kiểu quan hệ n-n; bổ sung template cho framework khác; CI chạy bộ e2e trên mọi schema mẫu.

---

## Tài liệu tham khảo
- NestJS, Prisma, Handlebars, React Flow, dnd-kit, Zustand, Zod, Docker Compose: tài liệu chính thức của từng dự án.
- `docs/process/*`: nhật ký tiến độ theo tuần của nhóm.
