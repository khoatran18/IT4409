# IT4409

## Chạy toàn bộ bằng Docker Compose

```bash
docker compose up -d --build                      # Postgres, Redis, backend, frontend
SEED_ON_START=true docker compose up -d --build   # kèm nạp tài khoản dev và dữ liệu mock
```

| Dịch vụ | Địa chỉ |
|---|---|
| Frontend (nginx, chuyển tiếp `/api/` sang backend) | http://localhost:8080 |
| Backend API | http://localhost:3100/api/v1 |
| Postgres / Redis | `localhost:5433` / `localhost:6379` |

- Image backend và frontend build từ `src/backend/Dockerfile` và `src/frontend/Dockerfile`, context là thư mục gốc repo.
- Chỉ cần DB để dev trên máy (chạy `nest start` và `vite` trực tiếp): `docker compose up -d postgres redis`.
- Đổi cổng hoặc bí mật bằng biến môi trường: `FRONTEND_PORT`, `BACKEND_PORT`, `JWT_SECRET`, `CORS_ORIGIN`.
- `SEED_ON_START=true` ghi đè schema của các project mock mỗi lần khởi động, nên chỉ bật khi cần.
