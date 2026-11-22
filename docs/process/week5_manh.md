# Tuần 5 · Manh: workflow, tài khoản UserApp, Stat và bộ lọc cột

Người thực hiện: Manh. Nội dung được đối chiếu từ `week5/manh` trong codeflow-studio và chuyển sang `feature/manh-workflow` trong IT4409.

## Đã làm

Các nhóm thay đổi được tách thành 8 commit code; commit tài liệu này ghi lại phạm vi và các phụ thuộc khi chuyển sang repo nộp.

| Commit (dự kiến) | Nội dung |
|---|---|
| `feat(generator)` workflow | Helper `workflowCode`: biên dịch đồ thị workflow (cây, condition hai nhánh) thành hàm async tuần tự; template `workflows/index.ts`, `conditions.ts`, `types.ts`; callApi gọi API entity thật, navigate, showMessage; lỗi dừng workflow và hiện thông báo |
| `feat(templates)` toast | `PageStateProvider` có thông báo (toast) cho `showMessage` và lỗi workflow; `useFire` truyền `message` vào workflow |
| `feat(templates)` tài khoản | `RegisterPage` (chỉ sinh khi `allowSelfRegister`), `ChangePasswordPage`, `UsersPage` (admin: tạo tài khoản, gán role, khóa/mở khóa, phân trang); `AuthContext` có `register`, `changePassword`; menu, route và `reservedRoutes` cập nhật |
| `feat(templates)` Stat và lọc | Component `Stat` (gọi `/stats`), bộ lọc cột trong `Table` (`filterFields`), `lib/filters.ts` (dựng `filter`), `api.stats()` trong api từng entity, `ListParams.filter` |
| `feat(registry)` | Component `Stat`, prop kiểu `field` và `fieldList` có `includeSystem`, `Table.filterFields`; Properties dựng control chọn field |
| `feat(renderer)` | Preview vẽ `Stat` và bộ lọc cột trên dữ liệu mẫu bằng logic thuần `data-logic.ts` (có test) |
| `test(templates)` | Test hành vi cho code workflow (biên dịch rồi chạy với API giả), kitchen-sink thêm 2 Stat và `filterFields`, cập nhật danh sách file và snapshot |
| `docs(process)` | File này |

## Quyết định kỹ thuật

- **Workflow là cây** (đã ràng buộc từ tuần 4) nên mỗi node thành một khối lệnh nối tiếp, condition thành `if/else`; không cần máy trạng thái. Node bắt đầu là node không có cạnh vào, giống renderer ở Studio, và có giới hạn độ sâu phòng đồ thị hỏng.
- **Một nguồn ngữ nghĩa**: `matches()` của code sinh ra là bản sao của `evaluateCondition` ở preview, nên cùng workflow cho cùng kết quả ở hai nơi. `saveAs` chưa dùng (preview cũng chưa dùng), `condition.source = result` đọc kết quả callApi gần nhất.
- **An toàn khi sinh code**: mọi giá trị người dùng (id workflow, entity, to, text, kind, op) đi qua `JSON.stringify`; `op` và `kind` chỉ nhận trong danh sách cố định; chú thích id node bị bỏ `*/`. Test dùng chuỗi độc hại để kiểm tra.
- **Register** chỉ sinh khi `allowSelfRegister` bật (template rỗng thì generator bỏ qua file), nên app không có route hay mã chết khi tắt.
- **UsersPage** chỉ gán role khác admin, đúng với luật tuần 4 (admin duy nhất là tài khoản seed); quy tắc thứ bậc vẫn do server kiểm tra, trang chỉ ẩn thao tác không hợp lệ.
- **Bộ lọc**: ref lọc theo `<tên>Id`, ô number/date là khoảng từ-đến, ô số sai định dạng bị bỏ qua (không gửi) để không gây 422.
- Template dùng hằng style thay cho `style={{ ... }}` vì `{{` trong file `.hbs` bị Handlebars hiểu là cú pháp.

## Kiểm chứng tại repo gốc

| Lệnh | Kết quả |
|---|---|
| `pnpm -r build`, `pnpm lint` | pass |
| `pnpm --filter frontend test` | 221 pass (gồm test `Stat`, bộ lọc, `data-logic`, `field-choices`) |
| `pnpm --filter backend test` (riêng nhánh này) | 250 pass, 10 fail: toàn bộ ở kitchen-sink, vì fixture dùng `Stat` mà validator (`COMPONENT_REGISTRY`, thuộc `week5/khoa`) chưa biết `Stat` ở nhánh này. Hết lỗi sau khi gộp |
| `pnpm --filter backend test:templates-fe` (3 schema trừ kitchen-sink) | `npm install`, `tsc --noEmit`, `vite build` pass với code workflow, Register, UsersPage, Stat, filter |

Chưa kiểm chứng: app sinh ra chạy trên trình duyệt với backend thật (Register, UsersPage, Stat, bộ lọc, workflow chạy thật); giao diện Studio trong trình duyệt (chỉ có test component). Kitchen-sink `test:templates-fe` và e2e sau gộp được chạy ở `week5/all`.

## Trạng thái trên repo nộp

- Không chạy test trong IT4409; các test và snapshot của repo gốc chưa được chuyển vì pipeline generator của hai repo khác nhau.
- Backend templates đang có trên nhánh IT4409 chưa cung cấp các endpoint mà phần UserApp này cần (`/auth/register`, `/auth/change-password`, `/users`, `/stats` và lọc cột). Cần ghép phần API/backend tương ứng trước khi các màn hình hoạt động end-to-end.

## Vấn đề gặp phải

- Lỗi Handlebars `Parse error` do `style={{ ... }}` trong template mới; đổi sang hằng số.
- Hai nhánh cùng sửa danh sách file trong `pipeline.spec.ts` và snapshot; sẽ conflict khi gộp, cần chạy lại `-u` sau gộp.
- Chưa chọn và áp UI kit (Tailwind hoặc Mantine) như kế hoạch; giao diện vẫn là style nội tuyến và CSS tối thiểu. Đây là hạng mục chưa làm của tuần 5.

## Chuyển tiếp

- **Khi gộp:** `Stat` và `filterFields` đã khớp hợp đồng A (`03_api_contract.md` mục 3.3c). Sau gộp chạy `test:templates-fe` đủ 4 schema, `test:generated`, cập nhật snapshot.
- **Tuần 6:** UI kit, sửa lỗi tích hợp, kiểm tay trên trình duyệt (workflow chạy thật, UsersPage), polish editor.
