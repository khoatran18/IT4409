# API Contract của CodeFlow Studio

Tài liệu này mô tả API của **Studio** (backend NestJS). API của app sinh ra (UserApp) có trong `README.md` bên trong file zip, vì mỗi dự án có entity khác nhau.

Nguồn đối chiếu: các controller trong `src/backend/src/modules/*` và các DTO (`*/dto/*.ts`).

## 1. Quy ước chung

| Mục | Giá trị |
|---|---|
| Địa chỉ gốc | `/api/v1` (ví dụ `http://localhost:3100/api/v1`) |
| Định dạng | JSON (`Content-Type: application/json`). Thiếu hoặc sai kiểu → `415` |
| Xác thực | Header `Authorization: Bearer <accessToken>`. Các endpoint ghi chú **Công khai** thì không cần |
| Access token | Sống 15 phút (`JWT_ACCESS_TTL`) |
| Refresh token | Chuỗi 64 ký tự `[A-Za-z0-9_-]`, sống 7 ngày (`JWT_REFRESH_TTL`), dùng để lấy cặp token mới |
| ID | UUID. ID sai định dạng → `422` |
| Giới hạn tốc độ | Theo IP, cửa sổ 60 giây: mặc định 100 lần; `login` 10 lần; `generate` và `code` 10 lần. Vượt → `429` kèm header `Retry-After` |

### Role

`admin` > `staff` > `user`. `user` chỉ được xem project được chia sẻ, không tạo và không sửa.

### Dạng phản hồi

Thành công, có nội dung:

```json
{ "data": { } }
```

Thành công không nội dung: `204`, body rỗng. Riêng `POST /projects/:id/generate` trả file zip, không bọc `data`.

Lỗi (mọi lỗi cùng một dạng):

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dữ liệu không hợp lệ",
    "details": [{ "path": "email", "message": "Email không đúng định dạng" }]
  }
}
```

| HTTP | `error.code` | Khi nào |
|---|---|---|
| 400 | `BAD_REQUEST` | JSON sai cú pháp hoặc sai cấu trúc |
| 401 | `UNAUTHENTICATED` | Thiếu, sai hoặc hết hạn token; sai email/mật khẩu |
| 403 | `FORBIDDEN` | Không đủ role hoặc không đủ quyền trên project |
| 404 | `NOT_FOUND` | Không có dữ liệu, hoặc không được phép biết là có tồn tại |
| 409 | `CONFLICT` | Trùng dữ liệu, sửa đè (sai `version`), dữ liệu vừa bị đổi |
| 413 | `PAYLOAD_TOO_LARGE` | Body quá lớn |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Không phải JSON |
| 422 | `VALIDATION_ERROR` | Dữ liệu sai quy tắc (DTO), ID không phải UUID |
| 429 | `RATE_LIMITED` | Quá giới hạn tốc độ |
| 500 | `INTERNAL_ERROR` | Lỗi máy chủ, không lộ chi tiết nội bộ |
| 503 | `SERVICE_UNAVAILABLE` | Redis không kiểm tra được giới hạn (với `login`, `generate`) |

### Các đối tượng trả về

Dạng dữ liệu dưới đây lấy từ phản hồi thật của API (kiểm tra bằng `scripts/demo-api.mjs`). Thời gian ở dạng chuỗi ISO 8601.

| Đối tượng | Các trường |
|---|---|
| Tài khoản (`user`) | `id`, `email`, `role` (danh sách `/users` có thêm `createdAt`) |
| Phiên đăng nhập | `accessToken`, `refreshToken`, `user` |
| Project | `id`, `name`, `schema`, `version`, `ownerId`, `workspaceId` (hoặc `null`), `createdAt`, `updatedAt`, `access` (`view` hoặc `edit`: quyền thực tế của người gọi) |
| Project trong danh sách | Như Project nhưng **không có** `schema` |
| Danh sách phân trang | `{ data: [...], meta: { page, pageSize, total } }` |
| Workspace | `id`, `name`, `createdBy`, `createdAt` |
| Thành viên workspace | `userId`, `email`, `role`, `createdAt` |
| Quyền chia sẻ (grant) | `userId`, `email`, `role`, `level`, `grantedBy`, `createdAt` |
| Nhật ký (audit) | `id`, `action`, `actorId`, `projectId`, `targetUserId`, `detail` (gồm `level`, `targetEmail`, `previousLevel`), `createdAt` |
| Kết quả kiểm tra | `{ valid, errors: [...], warnings: [{ path, code, message }] }` |
| File xem trước | `{ path, content }` |

### Quy tắc dữ liệu hay gặp

| Trường | Quy tắc |
|---|---|
| `email` | Tự `trim` và chuyển chữ thường; đúng định dạng email; không chứa `"`, `\`, khoảng trắng, ký tự điều khiển |
| `password` | 8 đến 72 byte (giới hạn của bcrypt), không để trống. Khi đăng nhập chỉ cần không rỗng |
| `role` | `admin`, `staff` hoặc `user` |
| `level` | `view` hoặc `edit` |
| `{userId \| email}` | Chọn **đúng một** trong hai để chỉ người dùng |

## 2. Xác thực (`/auth`)

| Method | Đường dẫn | Quyền | Body | Kết quả |
|---|---|---|---|---|
| POST | `/auth/register` | Công khai | `{ email, password }` | `201` `{ data: { accessToken, refreshToken, user } }`. Tài khoản luôn có role `user` |
| POST | `/auth/login` | Công khai | `{ email, password }` | `200` như trên. Sai thông tin → `401` |
| POST | `/auth/refresh` | Công khai | `{ refreshToken }` | `200` cặp token mới; token cũ bị thu hồi. Token sai, hết hạn → `401` |
| POST | `/auth/logout` | Đã đăng nhập | `{ refreshToken }` | `204`, thu hồi refresh token |
| GET | `/auth/me` | Đã đăng nhập | | `200` `{ data: { id, email, role } }` |

`user` trong kết quả có dạng `{ id, email, role }`. Không bao giờ trả mật khẩu.

## 3. Người dùng (`/users`) - chỉ `admin`

| Method | Đường dẫn | Body | Kết quả |
|---|---|---|---|
| GET | `/users` | | `200` danh sách `{ id, email, role }` |
| POST | `/users` | `{ email, password, role }` | `201` tài khoản mới. Email trùng → `409` |
| PATCH | `/users/:id` | `{ role }` | `200` tài khoản sau khi đổi. Đổi role của chính mình → `403` |

## 4. Workspace (`/workspaces`)

Workspace là nhóm người dùng; project có thể thuộc một workspace.

| Method | Đường dẫn | Quyền | Body | Kết quả |
|---|---|---|---|---|
| GET | `/workspaces` | Đã đăng nhập | | `200` các workspace mà mình là thành viên |
| POST | `/workspaces` | `admin` | `{ name }` (1 đến 100 ký tự) | `201` workspace mới |
| GET | `/workspaces/:id/members` | Thành viên | | `200` danh sách thành viên. Không phải thành viên → `404` |
| POST | `/workspaces/:id/members` | `admin` | `{ userId \| email, role? }` | `201` thành viên mới. Đã ở trong → `409` |
| DELETE | `/workspaces/:id/members/:userId` | `admin` | | `204`. Không có thành viên này → `404` |

## 5. Project (`/projects`)

Một project lưu **Project Schema** (JSON) mô tả toàn bộ ứng dụng cần sinh. Cấu trúc schema do Zod trong `@codeflow/schema` định nghĩa.

| Method | Đường dẫn | Quyền | Body / Query | Kết quả |
|---|---|---|---|---|
| GET | `/projects` | Đã đăng nhập | Query: `page` (≥1, mặc định 1), `pageSize` (1 đến 100, mặc định 10), `workspaceId?` | `200` `{ data: [Project không schema], meta: { page, pageSize, total } }`. Admin thấy tất cả, người khác thấy project của mình và được chia sẻ |
| POST | `/projects` | `admin`, `staff` | `{ name, workspaceId? }` (`name` có `trim`, không rỗng, tối đa theo giới hạn project) | `201` project mới. Không thuộc workspace → `403` |
| GET | `/projects/:id` | Có quyền xem | | `200` project kèm schema, `version`, quyền thực tế của mình |
| PUT | `/projects/:id` | Có quyền sửa | `{ schema, version }` | `200` project đã lưu, `version` tăng 1 |
| DELETE | `/projects/:id` | `admin` | | `204` |

Lưu project dùng **khóa lạc quan**: `version` gửi lên phải bằng version hiện tại. Lệch (người khác vừa lưu) → `409` "Project đã được thay đổi ở nơi khác". Khi lưu, schema chỉ cần hợp lệ ở mức cho phép lưu nháp; kiểm tra đầy đủ nằm ở bước Generate.

## 6. Kiểm tra và sinh code (`/projects/:id`)

| Method | Đường dẫn | Quyền | Body | Kết quả |
|---|---|---|---|---|
| POST | `/projects/:id/validate` | Có quyền sửa | | `200` `{ data: { valid, errors, warnings } }`. Schema sai vẫn trả `200` với `valid: false` và danh sách `errors` |
| GET | `/projects/:id/code` | Có quyền sửa | | `200` `[{ path, content }]` các file sẽ có trong zip (tab "Xem code"). Giới hạn `generate` |
| POST | `/projects/:id/generate` | Có quyền sửa | `{ adminEmail, adminPassword }` | `200` file zip (`application/zip`, `Content-Disposition: attachment`, `Cache-Control: no-store`). Giới hạn `generate` |

Ghi chú `generate`:

- `adminEmail`, `adminPassword` là tài khoản admin đầu tiên **của app sinh ra**, chỉ đi vào file `.env` trong zip. Không lưu vào Studio.
- Hai giá trị này không được chứa dấu `'`, dấu `\` hay ký tự điều khiển (tránh làm hỏng `.env`).
- Schema không đạt kiểm tra đầy đủ thì không sinh được code; xem lý do bằng `/validate`.

## 7. Chia sẻ và lịch sử cấp quyền (`/projects/:id`)

| Method | Đường dẫn | Quyền | Body | Kết quả |
|---|---|---|---|---|
| GET | `/projects/:id/grants` | Có quyền xem | | `200` danh sách người được chia sẻ và mức quyền |
| POST | `/projects/:id/grants` | Đủ điều kiện cấp quyền (bên dưới) | `{ userId \| email, level }` | `201` grant. Người nhận không tồn tại → `404` |
| DELETE | `/projects/:id/grants/:userId` | Đủ điều kiện | | `204`. Không có grant → `404` |
| GET | `/projects/:id/audit` | Có quyền xem | | `200` lịch sử cấp và thu hồi quyền |

Điều kiện cấp quyền (vi phạm → `403` kèm lý do):

| Quy tắc | Thông báo |
|---|---|
| `user` không được cấp quyền cho ai | Tài khoản user không được cấp quyền cho ai |
| Chỉ cấp cho role thấp hơn mình | Chỉ được cấp quyền cho role thấp hơn mình |
| Không cấp mức cao hơn mức mình có | Không thể cấp mức quyền cao hơn mức mình đang có |
| Mức `edit` chỉ cho `staff` trở lên | Mức edit chỉ dành cho staff trở lên |
| Chủ project đã có toàn quyền | Chủ project đã có toàn quyền |

Audit chỉ ghi việc cấp và thu hồi quyền; Studio không có lịch sử chỉnh sửa nội dung project.

## 8. Ví dụ nhanh

Đăng nhập rồi lưu project:

```http
POST /api/v1/auth/login
{ "email": "staff@example.com", "password": "Passw0rd!" }

200
{ "data": { "accessToken": "eyJ...", "refreshToken": "Ab3...", "user": { "id": "…", "email": "staff@example.com", "role": "staff" } } }
```

```http
PUT /api/v1/projects/6f1c…
Authorization: Bearer eyJ...
{ "schema": { "meta": { "name": "Quản lý kho" } }, "version": 3 }

409
{ "error": { "code": "CONFLICT", "message": "Project đã được thay đổi ở nơi khác, hãy tải lại", "details": [] } }
```

## 9. Chạy thử toàn bộ API

`node scripts/demo-api.mjs` gọi lần lượt tất cả endpoint ở trên (cả trường hợp đúng và bị từ chối) và in bảng kết quả. Hiện tại: 37/37 bước đúng như mong đợi.

## 10. Chưa có trong tài liệu này

- Phần mô tả chi tiết từng trường trong `schema` của project (xem Zod trong `src/schema/src`).
- File OpenAPI/Swagger dạng máy đọc được. Tài liệu này viết tay từ controller, nên khi sửa controller hay DTO cần cập nhật theo.
