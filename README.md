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

Tắt:

```bash
docker compose stop          # dừng container, giữ dữ liệu, bật lại bằng `docker compose start`
docker compose down          # dừng và xóa container, vẫn giữ dữ liệu Postgres và Redis
docker compose down -v       # xóa luôn dữ liệu (volume)
```

## Chạy trên Kubernetes (minikube)

Manifest nằm trong thư mục `k8s/` (namespace `codeflow`, gồm Postgres, Redis, backend, frontend). Cần cài sẵn Docker, `minikube` và `kubectl`.

```bash
minikube start --driver=docker
docker build -f src/backend/Dockerfile  -t codeflow-backend:local .     # build bằng Docker máy chủ
docker build -f src/frontend/Dockerfile -t codeflow-frontend:local .
minikube image load codeflow-backend:local                              # nạp image vào minikube
minikube image load codeflow-frontend:local
kubectl apply -f k8s/
kubectl -n codeflow rollout status deploy/backend --timeout=300s
kubectl -n codeflow port-forward svc/frontend 8080:80   # giữ terminal này mở
```

Mở http://localhost:8080 (hoặc chạy `minikube service frontend -n codeflow` để minikube tự mở trình duyệt). Tài khoản dev: `admin@codeflow.local` / `Admin@12345`.

| Việc | Lệnh |
|---|---|
| Xem trạng thái | `kubectl -n codeflow get pods` |
| Xem log backend | `kubectl -n codeflow logs deploy/backend` |
| Build lại sau khi sửa code | chạy lại `docker build` và `minikube image load` cho image vừa sửa, rồi `kubectl -n codeflow rollout restart deploy/backend deploy/frontend` |

Tắt:

```bash
kubectl -n codeflow scale deploy --all --replicas=0   # tạm dừng ứng dụng, giữ dữ liệu (bật lại: --replicas=1)
kubectl delete namespace codeflow                     # xóa ứng dụng, mất cả dữ liệu Postgres
minikube stop                                         # tắt cluster, giữ lại để bật sau
minikube delete                                       # xóa hẳn cluster
```
Chọn tùy mức: chỉ chạy các dòng cần thiết, không cần chạy cả block.

- Image được nạp thẳng vào minikube nên manifest dùng `imagePullPolicy: Never`, không cần registry. Không dùng `eval $(minikube docker-env)`: runtime mặc định của minikube là containerd, không có Docker daemon để build.
- Nếu pod báo `ErrImageNeverPull` thì image chưa được nạp: kiểm tra bằng `minikube image ls | grep codeflow`.
- Lần build đầu mất vài phút. Backend tự `prisma migrate deploy` và nạp dữ liệu dev khi khởi động.
- `k8s/01-config.yaml` chứa giá trị chạy thử (`JWT_SECRET`, mật khẩu Postgres). Khi triển khai thật phải đổi và không commit giá trị thật. Đặt `SEED_ON_START` thành `"false"` nếu không muốn ghi đè project mẫu.

## Triển khai lên cloud (Render)

`render.yaml` là Blueprint gồm Postgres, Redis (Key Value), backend và frontend, đều gói free ở khu vực Singapore.

1. Render Dashboard, chọn New, rồi Blueprint, chọn repo này.
2. Điền tay hai biến sau khi biết URL của nhau: `CORS_ORIGIN` (URL frontend, không có `/` cuối) và `VITE_API_URL` (URL backend kèm `/api/v1`).
3. Tự động deploy sau mỗi lần CI xanh trên `main`: tạo Deploy Hook cho backend và frontend trên Render, lưu vào GitHub Secrets `RENDER_BACKEND_HOOK` và `RENDER_FRONTEND_HOOK`. Thiếu secret thì CI bỏ qua bước deploy.
