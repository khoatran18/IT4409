# Studio frontend

React 19 + TypeScript + Vite. Giao diện của Studio: quản lý project, workspace, chia sẻ, và các tab thiết kế một project.

## Chạy

Xem README ở thư mục gốc (cần backend đang chạy; Vite proxy `/api` sang backend, đổi bằng `VITE_API_PROXY`).

```bash
pnpm --filter frontend dev      # http://localhost:5173
pnpm --filter frontend test     # vitest
pnpm --filter frontend lint
```

## Cấu trúc `src/`

| Thư mục | Việc |
|---|---|
| `core/registry` | Khai báo component (props, sự kiện, template) và node workflow; palette và Properties dựng từ đây |
| `core/schema-store` | Store (zustand) giữ Project Schema và các phép biến đổi thuần (entity, trang, role, workflow), có test |
| `core/renderer` | Preview: vẽ schema thành UI thật trên dữ liệu mẫu, chạy workflow giả lập (`run-workflow.ts`, dùng runtime chung của `@codeflow/schema`), logic lọc, thống kê và gom nhóm (`data-logic.ts`), biểu đồ SVG (`ChartView.tsx`) |
| `features/auth` | Đăng nhập, đăng ký, route được bảo vệ |
| `features/projects` | Danh sách project (lọc theo workspace), màn hình project với các tab, lưu có khóa lạc quan |
| `features/data`, `roles`, `design`, `workflow` | Các tab Data (kèm hook phía server của entity), Roles, Design (canvas, Properties, preview), Workflow (React Flow) |
| `features/workspaces`, `sharing`, `code`, `generate` | Workspace và thành viên, hộp thoại chia sẻ, xem code chỉ đọc, Generate |
| `shared` | Client API (tự refresh token), UI dùng chung (`ui/`: Button, Input, Alert, Card, Badge, PageHeader, ThemeToggle), `theme.ts`, tiện ích test |

## Thêm component mới

1. `core/registry/components.ts`: gọi `register({ type, props, events, template })`.
2. `core/renderer/components.tsx`: `registerRenderer('<Tên>', Component)` để vẽ trong preview.
3. Phía generator (xem `src/backend/README.md`): `COMPONENT_REGISTRY` và template `.tsx.hbs`.

Prop kiểu `entityRef`, `field`, `fieldList`, `route`, `stringList` được Properties dựng control tương ứng, không cần viết UI riêng.

## Thêm node workflow mới

1. `@codeflow/schema`: thêm tên vào `WORKFLOW_NODE_TYPES` (và nhánh mới nếu có vào `WORKFLOW_BRANCHES`); logic dùng chung (nội suy, điều kiện, biến) viết trong `src/schema/src/workflow-runtime.ts`, rồi chép sang `src/backend/src/templates/frontend/src/workflows/runtime.ts.raw`.
2. `core/registry/workflow-nodes.ts`: `registerNode({ type, config, branches?, validate? })`; panel cấu hình và palette dựng từ đây (icon ở `features/workflow/NodeIcon.tsx`).
3. `core/renderer/run-workflow.ts`: thêm nhánh chạy cho preview.
4. Backend: `src/generator/helpers/workflow.ts` (sinh code) và `src/schema-validator/workflow-checks.ts` (kiểm cấu hình, nhánh).
5. Nếu node chạy được ở server (dùng trong hook của entity), thêm vào `SERVER_NODE_TYPES` của `@codeflow/schema` và xử lý ở `serverCallApiCode`/`nodeCode` (target `server`) của generator.
6. Thêm kịch bản vào `core/renderer/workflow-parity.spec.ts`: test này chạy cùng workflow bằng preview và bằng code sinh ra rồi so hiệu ứng.

## Giao diện

- Token màu trong `src/index.css` (`--bg`, `--accent`, `--border`…): nền trung tính ấm + một màu nhấn cam đất; khối `:root[data-theme='dark']` là bản tối (bề mặt sáng hơn nền để tạo chiều sâu). Component chỉ dùng token, không dùng màu cố định.
- `shared/theme.ts` giữ chế độ sáng/tối (lưu `localStorage`, mặc định theo hệ thống); script nhỏ trong `index.html` gắn `data-theme` trước khi vẽ để không nháy sai màu. Nút chuyển: `shared/ui/ThemeToggle.tsx`.
- Icon dùng `lucide-react`; `Button` nhận prop `icon`.

## Kiểm thử

Test component chạy trong jsdom (không kiểm kéo thả bằng chuột thật). Kiểm tay trên trình duyệt: xem `docs/process/week6_*.md`.
