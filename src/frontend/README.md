# Studio Frontend

Giao diện của CodeFlow Studio, xây dựng bằng React, TypeScript và Vite. Studio cho phép chọn project, thiết kế trang bằng component, cấu hình workflow và xem preview.

## Chạy local

Chạy từ thư mục gốc repo. Backend cần chạy để các màn hình gọi được API; xem README gốc để dựng các dịch vụ.

```bash
pnpm --filter frontend dev
pnpm --filter frontend build
pnpm --filter frontend test
pnpm --filter frontend lint
```

## Cấu trúc mã nguồn

| Thư mục | Vai trò |
|---|---|
| `src/app` | Router và layout ngoài của Studio |
| `src/core/registry` | Định nghĩa component và workflow node cho editor |
| `src/core/schema-store` | Store Project Schema và các thao tác cập nhật schema |
| `src/core/renderer` | Preview component, dữ liệu mẫu và mô phỏng workflow |
| `src/features/auth` | Đăng nhập và đăng ký Studio |
| `src/features/projects` | Danh sách và chọn project |
| `src/features/design` | Canvas, pages, Properties và preview |
| `src/features/workflow` | Workflow editor dùng React Flow |
| `src/shared` | API client, token, lỗi và UI dùng chung |