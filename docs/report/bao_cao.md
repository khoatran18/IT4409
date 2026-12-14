# Hệ thống tự động sinh mã nguồn từ kéo thả và workflow (Codeflow Studio)

Học phần: Công nghệ Web và dịch vụ trực tuyến · Giảng viên hướng dẫn: thầy Đỗ Bá Lâm · Hà Nội - 2026

> Các sơ đồ trong báo cáo được lưu tại `docs/puml/*.puml` (PlantUML) với file giao diện dùng chung `_style.iuml`.
> Lệnh xuất ảnh: `plantuml -tpng docs/puml/*.puml`

---

## Phân công và mức độ đóng góp

| STT | Họ và tên | Công việc phụ trách | Đóng góp |
|---|---|---|---|
| 1 | Trần Minh Khoa (20235121) | • Thiết kế cấu trúc Project Schema dùng chung; cấu hình workspace và môi trường cơ sở dữ liệu (PostgreSQL, Redis).<br>• Xây dựng Studio Backend (NestJS): xác thực, phân quyền, quản lý dự án (kiểm soát xung đột khi sửa đồng thời), workspace và chia sẻ quyền.<br>• Xây dựng các lớp bảo vệ API (ghi log, giới hạn tần suất bằng Redis, kiểm tra dữ liệu đầu vào, xử lý lỗi thống nhất).<br>• Phát triển bộ kiểm tra schema, bộ sinh mã nguồn (hỗ trợ PostgreSQL/MySQL) và template backend cho ứng dụng sinh ra (Express, Prisma).<br>• Xây dựng trang quản trị Studio, viết kiểm thử toàn trình (E2E), thiết lập CI/CD và triển khai hệ thống. | 50% |
| 2 | Đỗ Đức Mạnh (20235151) | • Xây dựng lõi editor: danh mục component, quản lý trạng thái bằng Zustand và các thao tác thêm, sửa, xóa trên trang, thành phần giao diện và workflow.<br>• Phát triển giao diện thiết kế kéo thả (dnd-kit), chỉnh sửa thuộc tính và quản lý định tuyến trang.<br>• Xây dựng trình vẽ workflow (React Flow), cấu hình thống kê và bộ lọc dữ liệu.<br>• Phát triển tính năng xem trước ứng dụng với dữ liệu mẫu và mô phỏng workflow.<br>• Phát triển template frontend cho ứng dụng sinh ra (React, Vite, Nginx, Docker) và viết kiểm thử cho editor, bộ hiển thị xem trước (renderer), template. | 50% |
| | **Tổng mức đóng góp** | | **100%** |

### Thống kê commit trên GitHub

![Thống kê commit trên GitHub (Insights → Contributors)](../asset/commit_github_web.png)

Trên biểu đồ thống kê, số lượng dòng code thêm mới của Trần Minh Khoa chênh lệch khá nhiều so với Đỗ Đức Mạnh. Tuy nhiên, phần lớn số dòng này đến từ các file khóa phụ thuộc (lockfile) và các file snapshot test được sinh tự động khi đẩy lên GitHub, nên không phản ánh trực tiếp khối lượng mã nguồn viết tay. Tỷ lệ đóng góp thực tế (50% – 50%) được đánh giá dựa trên phân công công việc cụ thể ở bảng trên.

---

## Lời cảm ơn

Trong quá trình thực hiện đề tài **Hệ thống tự động sinh mã nguồn từ kéo thả và workflow** thuộc học phần *Công nghệ Web và dịch vụ trực tuyến*, nhóm chúng em đã có cơ hội nghiên cứu sâu hơn về cách kết hợp giao diện thiết kế trực quan, mô hình hóa luồng xử lý (workflow) và kỹ thuật sinh mã nguồn tự động để giải quyết bài toán xây dựng ứng dụng web.

Nhóm xin gửi lời cảm ơn chân thành đến thầy Đỗ Bá Lâm — giảng viên hướng dẫn học phần — đã tận tình giảng dạy, định hướng và đóng góp nhiều ý kiến quý báu trong suốt quá trình thực hiện đề tài. Những chỉ dẫn của thầy đã giúp nhóm hoàn thiện tư duy từ khâu phân tích yêu cầu, thiết kế kiến trúc đến triển khai và kiểm thử sản phẩm.

Nhóm cũng cảm ơn sự phối hợp, hỗ trợ lẫn nhau giữa các thành viên để cùng hoàn thành sản phẩm và báo cáo này. Nhóm rất mong nhận được những nhận xét, góp ý từ thầy để tiếp tục hoàn thiện đề tài hơn nữa.

*Nhóm thực hiện đề tài*

---

## Tóm tắt
Đề tài xây dựng **CodeFlow Studio**, hệ thống no-code cho phép người dùng khai báo dữ liệu, kéo thả giao diện và vẽ workflow để tự động sinh ra một ứng dụng quản trị hoàn chỉnh (frontend, backend, Docker) chạy được bằng một lệnh. Hệ thống gồm giao diện editor (React), máy chủ Studio (NestJS, PostgreSQL, Redis) và bộ sinh mã nguồn; ứng dụng sinh ra hỗ trợ đăng nhập, phân quyền theo vai trò, thêm sửa xóa, quan hệ giữa các bảng, thống kê và workflow chạy thật. Hệ thống được triển khai bằng Docker Compose, Kubernetes và Render, có kiểm thử tự động và các cơ chế bảo mật nhiều lớp.

- **Mã nguồn (GitHub, public):** https://github.com/khoatran18/IT4409
- **Website online:** https://codeflow-frontend-gp7q.onrender.com

---

## 1. Đặt vấn đề

### 1.1. Bài toán
Nhiều cá nhân và doanh nghiệp có nhu cầu xây dựng các ứng dụng quản lý chuyên biệt (như quản lý kho, bán hàng hay chăm sóc khách hàng) nhưng thiếu kiến thức lập trình. **Codeflow Studio** được phát triển như một nền tảng *no-code* giúp người dùng không chuyên về kỹ thuật tự thiết kế và xuất ra mã nguồn hoàn chỉnh theo đúng bài toán thực tế. Thông qua thao tác khai báo dữ liệu, kéo thả giao diện và thiết kế *workflow* trực quan, hệ thống tự động sinh trọn bộ mã nguồn gồm giao diện, server, database và cấu hình triển khai.
- **Studio**: Nền tảng no-code bao gồm trình thiết kế giao diện, API quản lý dự án và bộ sinh mã nguồn.
- **UserApp**: Ứng dụng hoàn chỉnh được Studio sinh ra cho người dùng.
- **Project Schema**: Tài liệu JSON mô tả toàn bộ cấu trúc của một UserApp (dữ liệu, vai trò, phân quyền, giao diện, workflow), đóng vai trò cầu nối thống nhất giữa trình thiết kế và bộ sinh mã.

### 1.2. Phạm vi chức năng

| Nhóm chức năng | Mô tả chính |
|---|---|
| Quản lý tài khoản và dự án | Đăng ký, đăng nhập, phân quyền tài khoản theo vai trò (`admin`, `staff`, `user`); tạo, lưu trữ và chia sẻ dự án với quyền xem hoặc chỉnh sửa. |
| Thiết kế ứng dụng trực quan | Khai báo thực thể và trường dữ liệu; kéo thả giao diện theo trang; thiết kế workflow; tùy chỉnh giao diện và xem trước ngay với dữ liệu mẫu. |
| Sinh mã nguồn | Kiểm tra tính hợp lệ của dự án; xem trước mã nguồn; đóng gói và tải về dưới dạng file ZIP; hỗ trợ cơ sở dữ liệu PostgreSQL và MySQL. |
| Ứng dụng sinh ra (UserApp) | Có sẵn tính năng đăng nhập, phân quyền theo vai trò, thao tác thêm/xem/sửa/xóa (CRUD) trên các bảng có liên kết dữ liệu, tìm kiếm, lọc, thống kê, biểu đồ, thực thi workflow và quản lý người dùng. |

---

## 2. Phân tích bài toán và yêu cầu

### 2.1. Tác nhân và use case
Hệ thống phân tách rõ hai nhóm người dùng:
- **Trên Studio**: Gồm 3 vai trò phân cấp theo thứ bậc `admin > staff > user`, đảm nhiệm từ quản trị hệ thống đến tạo, chỉnh sửa và chia sẻ dự án.
- **Trên UserApp**: Mặc định có `admin` và `user`, đồng thời cho phép người tạo dự án định nghĩa thêm các vai trò tùy chỉnh phù hợp với nghiệp vụ riêng.

*Hình 2.1 – Use case: `docs/puml/01_use_case.puml`*

### 2.2. Yêu cầu phi chức năng

| Yêu cầu | Giải pháp đáp ứng |
|---|---|
| Bảo mật | Dữ liệu gửi lên đều được backend kiểm tra chặt chẽ; xác thực bằng token có thời hạn; phân quyền theo vai trò và giới hạn tần suất request. Khóa ký token (JWT) và mật khẩu database của UserApp được tạo ngẫu nhiên theo từng lần xuất mã; mọi nội dung người dùng cấu hình đều được làm sạch để tránh chèn mã độc vào mã nguồn sinh ra. |
| Khả năng chịu lỗi | Nếu bộ nhớ đệm Redis (dùng để giới hạn tần suất truy cập) gặp sự cố, các API thông thường vẫn hoạt động; riêng tác vụ đăng nhập và sinh mã sẽ tạm ngưng để tránh bị lạm dụng. Hệ thống phát hiện xung đột nếu có nhiều người cùng sửa một dự án, đồng thời UserApp biết tự chờ cơ sở dữ liệu sẵn sàng trước khi khởi chạy. |
| Tính dễ sử dụng | Giao diện có hướng dẫn trực tiếp, đánh dấu rõ các trường bắt buộc và chỉ cho phép sinh mã khi cấu hình dự án đã hợp lệ. |

---

## 3. Phân tích và thiết kế hệ thống

### 3.1. Kiến trúc tổng thể
Hệ thống Studio được tổ chức theo mô hình **client-server**:
- **Client:** giao diện web (React) chạy trên trình duyệt, gửi yêu cầu tới server qua API.
- **Server:** máy chủ API (NestJS), bên trong tổ chức theo kiến trúc **3 tầng** (Controller, Service, Repository), được trình bày ở mục 3.2.
- **Lưu trữ:** PostgreSQL lưu dữ liệu, Redis dùng để đếm số request.

*Hình 3.1 – Kiến trúc tổng thể: `docs/puml/02_system_architecture.puml`*

### 3.2. Studio backend
Backend được chia thành các module theo từng nhóm chức năng, bên trong mỗi module tổ chức theo 3 tầng quen thuộc: **Controller** (tiếp nhận request) → **Service** (xử lý nghiệp vụ và kiểm tra quyền) → **Repository** (truy cập cơ sở dữ liệu, thực hiện qua Prisma).

Trước khi đi vào Controller, mọi request đều đi qua 4 lớp bảo vệ chung:
1. **Bảo mật và ghi log:** Bổ sung header bảo mật, kiểm soát CORS và ghi nhận lịch sử request.
2. **Kiểm tra dữ liệu:** Chỉ chấp nhận định dạng JSON hợp lệ, tự động loại bỏ hoặc từ chối các trường hợp sai kiểu.
3. **Giới hạn tần suất:** Kiểm soát số lượng request từ mỗi địa chỉ IP để tránh quá tải hoặc tấn công spam.
4. **Xác thực và phân quyền:** Kiểm tra tính hợp lệ của token và quyền hạn tương ứng của người dùng.

Các chức năng của Studio backend (đặc tả từng endpoint nằm trong `docs/api-contract.md`):

| Module | Chức năng |
|---|---|
| **Xác thực và tài khoản** (`auth`, `users`) | Đăng ký (luôn có vai trò `user`), đăng nhập, đăng xuất. Đăng nhập trả access token và fresh token. Admin xem danh sách, tạo tài khoản và đổi vai trò người khác |
| **Phân quyền (RBAC)** | Ba vai trò `admin`, `staff`, `user` (`user` chỉ được xem) |
| **Dự án** (`projects`) | Tạo (admin, staff), xem danh sách có phân trang, xem chi tiết, lưu Project Schema, xóa. Admin thấy mọi dự án, người khác thấy dự án của mình và dự án được chia sẻ. Lưu có kiểm tra phiên bản để phát hiện xung đột khi nhiều người cùng sửa |
| **Sinh mã** (`generate`) | Kiểm tra đầy đủ Project Schema (báo lỗi và cảnh báo kèm vị trí), xem trước các file sẽ sinh, xuất file ZIP kèm tài khoản admin cho UserApp |
| **Workspace và chia sẻ** (`workspaces`, `grants`) | Admin tạo không gian làm việc nhóm và quản lý thành viên. Dự án được chia sẻ với quyền xem hoặc sửa (chỉ cấp cho vai trò thấp hơn mình, quyền sửa dành cho staff trở lên), có thể thu hồi; mọi lần cấp và thu hồi được ghi nhật ký |

*Hình 3.2 – Middleware và 3 tầng của Studio backend: `docs/puml/03_backend_modules.puml`*

### 3.3. Studio frontend
Giao diện Studio chỉ làm việc trên một dữ liệu duy nhất là Project Schema nằm ngay trên trình duyệt: mọi thao tác kéo thả hay chỉnh sửa đều sửa dữ liệu này, bấm Lưu thì gửi lên server. Studio có giao diện sáng và tối. Các chức năng của editor:

| Nhóm | Chức năng |
|---|---|
| **Tài khoản và dự án** | Đăng ký, đăng nhập; xem, tạo, mở dự án. Cảnh báo khi rời trang mà chưa lưu |
| **Dữ liệu và phân quyền UserApp** | Khai báo bảng dữ liệu (entity) và các cột (chữ, số, đúng/sai, ngày, danh sách chọn, tham chiếu) kèm các ràng buộc như bắt buộc, không trùng, chỉ thấy dữ liệu của mình. Khai báo vai trò và chọn quyền thêm, xem, sửa, xóa của từng vai trò trên từng bảng |
| **Thiết kế giao diện UserApp** | Kéo thả 13 loại component (bảng, form, nút, thẻ thống kê, biểu đồ, lưới...) vào trang, có thể lồng nhau; chỉnh thuộc tính ở bảng Properties; quản lý nhiều trang và đường dẫn |
| **Workflow** | Vẽ luồng xử lý bằng sơ đồ nút nối nhau (gọi API, chuyển trang, hiện thông báo, điều kiện, xác nhận, biến, chờ, lặp) và gắn vào sự kiện của component hoặc của bảng dữ liệu |
| **Cấu hình ứng dụng** | Chọn màu nhấn và độ bo góc; cấu hình CORS, giới hạn request, khóa đăng nhập, thời hạn token cho UserApp |
| **Xem trước và sinh mã** | Xem trước dựng ngay giao diện demo từ Project Schema bằng dữ liệu mẫu và mô phỏng workflow, không cần sinh mã. Tab Generate hiển thị lỗi và cảnh báo, chỉ cho sinh khi schema hợp lệ rồi tải file ZIP; tab Xem code cho xem các file sẽ sinh |
| **Hợp tác và quản trị** | Quản lý workspace và thành viên; chia sẻ dự án với quyền xem hoặc sửa và xem lịch sử cấp quyền; trang quản lý tài khoản dành cho admin |

*Hình 3.3 – Các khối chính của editor: `docs/puml/10_frontend_editor.puml`*

### 3.4. Cơ sở dữ liệu
Dữ liệu của Studio được lưu trên PostgreSQL với 7 bảng:

| Bảng | Lưu gì |
|---|---|
| `users` | Tài khoản: email, mật khẩu (đã băm) và vai trò |
| `refresh_tokens` | Sau khi đăng nhập, người dùng nhận access token (15 phút) và refresh token sống lâu hơn (7 ngày). Khi token truy cập hết hạn, trình duyệt gửi token làm mới để lấy cặp mới mà không phải đăng nhập lại |
| `projects` | Các dự án; mỗi dự án có một cột `schema` chứa Project Schema (xem bên dưới) và số `version` để chống ghi đè |
| `workspaces` | Nhóm làm việc chung |
| `workspace_members` | Ai thuộc workspace nào, với vai trò gì |
| `project_grants` | Quyền chia sẻ dự án cho người khác (xem hoặc sửa) |
| `audit_logs` | Nhật ký tạo dự án, cấp và thu hồi quyền. Bảng này không nối khóa ngoại với các bảng khác nên vẫn giữ nguyên lịch sử khi dự án hoặc tài khoản liên quan bị xóa |

**Project Schema** là file JSON mô tả toàn bộ UserApp cần sinh (dữ liệu, giao diện, quyền, workflow...). Nó được lưu trong cột `schema` của bảng `projects`. Khi kéo thả, Studio sửa file này. Khi Generate, bộ sinh code đọc file này để tạo UserApp.

*Hình 3.4 – ER của Studio: `docs/puml/04_er_studio.puml`*
*Hình 3.5 – Cấu trúc bên trong Project Schema (là dữ liệu JSON nằm trong cột `schema`, không phải các bảng riêng): `docs/puml/05_project_schema_class.puml`*

### 3.5. Chức năng của UserApp

*UserApp* là ứng dụng quản trị hoàn chỉnh được đóng gói sẵn dưới dạng tệp *ZIP* khi xuất dự án. Các chức năng cốt lõi của *UserApp* được tổ chức theo sáu nhóm chính sau đây:

| Nhóm chức năng | Mô tả chi tiết |
|---|---|
| **Giao diện** | Giao diện xây dựng bằng *React* tích hợp điều hướng theo phân quyền, màn hình đăng nhập và đổi mật khẩu; hiển thị đầy đủ các *component* đã thiết kế trên *Studio*; bố cục đáp ứng (*responsive*) theo kích thước màn hình và áp dụng bảng màu theo *theme* đã chọn. |
| **Quản lý dữ liệu** | Hỗ trợ đầy đủ thao tác thêm, xem, sửa, xóa (*CRUD*) cho từng bảng dữ liệu, đi kèm phân trang, tìm kiếm, sắp xếp và lọc. Hỗ trợ mối quan hệ một-nhiều giữa các bảng (cho phép chọn bản ghi liên quan khi nhập liệu và chặn xóa bản ghi đang có bản ghi con tham chiếu). Thực hiện kiểm tra tính hợp lệ của dữ liệu ở cả phía giao diện (*frontend*) và máy chủ (*backend*). |
| **Thống kê và biểu đồ** | Cung cấp các thẻ chỉ số tổng hợp (đếm số lượng, tính tổng, trung bình, giá trị nhỏ nhất và lớn nhất) cùng các dạng biểu đồ cột, biểu đồ tròn và biểu đồ đường. |
| **Luồng công việc (*Workflow*)** | Thực thi trực tiếp các *workflow* đã thiết kế ở *Studio*, có thể kích hoạt từ giao diện (khi nhấp nút hoặc khi mở trang) hoặc tự động chạy ở phía *server* sau các sự kiện tạo, cập nhật hay xóa bản ghi. |
| **Tài khoản và phân quyền (*RBAC*)** | Hỗ trợ đăng nhập, đăng xuất và đổi mật khẩu. Tài khoản *Admin* có thể tạo người dùng mới, thay đổi vai trò, khóa hoặc mở khóa tài khoản, đồng thời hệ thống luôn đảm bảo duy trì tối thiểu một tài khoản *Admin* đang hoạt động. Mỗi vai trò được cấu hình quyền thêm, xem, sửa, xóa riêng cho từng bảng và hỗ trợ chế độ *"chỉ xem dữ liệu của mình"*; *backend* kiểm soát chặt chẽ truy cập trái quyền, kết hợp giao diện ẩn các thao tác không được phép. |
| **Triển khai (*Docker*) và *script* tự động hóa** | Cung cấp tệp `docker-compose.yml` điều phối cơ sở dữ liệu (*PostgreSQL* hoặc *MySQL*), dịch vụ *backend* và dịch vụ *frontend*; *backend* tự động khởi tạo lược đồ bảng và tài khoản *Admin* mặc định ở lần chạy đầu tiên, dữ liệu được lưu bền vững qua *docker volume*. Đi kèm bộ *script* `start` (kiểm tra môi trường *Docker*, tự sinh tệp `.env` với khóa bí mật ngẫu nhiên và khởi chạy hệ thống) cùng *script* `stop` (dừng dịch vụ, hỗ trợ tùy chọn xóa sạch dữ liệu), tương thích cả đa nền tảng (`.sh` cho *Linux*, *macOS* và `.ps1`, `.bat` cho *Windows*), kèm tệp `README` hướng dẫn vận hành và danh mục *API*. |

Các cơ chế bảo vệ của UserApp (token, giới hạn request, khóa khi sai mật khẩu, header bảo mật...) được trình bày ở mục 3.7.

### 3.6. Luồng sinh UserApp
Quá trình biến một bản thiết kế trên trình duyệt thành ứng dụng chạy được diễn ra qua các bước sau:

1. **Thiết kế và lưu nháp:** Mọi thao tác kéo thả trên Studio chỉ cập nhật `Project Schema` ở phía trình duyệt. Khi người dùng lưu, schema được gửi về backend; ở bước này hệ thống cho phép lưu ngay cả khi cấu hình chưa hoàn thiện hết.
2. **Kiểm tra và sinh mã:** Khi bấm Generate, backend lấy schema từ cơ sở dữ liệu, kiểm tra toàn bộ ràng buộc (tên bảng, đường dẫn, quan hệ, kiểu dữ liệu) rồi đưa qua quy trình sinh mã 7 bước để kết hợp với các bộ template và đóng gói thành file ZIP.
3. **Chuyển đổi workflow:** Mỗi workflow được mô hình hóa như một cây các bước nối tiếp không vòng lặp (ví dụ: kiểm tra điều kiện, biến đổi hoặc cập nhật dữ liệu tuần tự), do đó có thể biên dịch thẳng thành mã xử lý. Bộ thực thi workflow dùng chung một logic cho cả chế độ Xem trước trên Studio và khi chạy thật trên UserApp.
4. **Đóng gói UserApp:** File ZIP xuất ra đã tích hợp sẵn `docker-compose.yml` để khởi chạy đồng bộ cả database, backend và frontend. Kiến trúc backend của UserApp cũng tuân theo mô hình 3 tầng và có các lớp middleware bảo vệ tương tự Studio.

*Hình 3.6 – Từ Project Schema trong DB đến file ZIP: `docs/puml/06_generator_pipeline.puml`*
*Hình 3.7 – Sequence Generate: `docs/puml/07_seq_generate.puml`*
*Hình 3.8 – Triển khai UserApp: `docs/puml/12_generated_app_deployment.puml`*
*Hình 3.9 – Middleware và 3 tầng của UserApp: `docs/puml/15_userapp_layers.puml`*
*Hình 3.10 – Một request CRUD của UserApp: `docs/puml/13_seq_userapp_crud.puml`*

### 3.7. An toàn, bảo mật

| Nhóm | Cơ chế bảo vệ |
|---|---|
| Xác thực | Mật khẩu người dùng được băm an toàn trước khi lưu trữ. Hệ thống sử dụng access token có thời hạn ngắn kết hợp với refresh token được lưu dạng băm, tự động cấp mới và vô hiệu hóa mã cũ sau mỗi lần gia hạn phiên. |
| Phân quyền (RBAC) | Áp dụng kiểm soát truy cập theo vai trò (`admin`, `staff`, `user`) và đối chiếu lại quyền hạn trực tiếp với cơ sở dữ liệu ở mỗi request. Khi chia sẻ dự án, người dùng chỉ có thể cấp quyền cho tài khoản có vai trò thấp hơn và quyền chỉnh sửa chỉ áp dụng từ mức `staff` trở lên. |
| Kiểm tra dữ liệu | Mọi dữ liệu đầu vào đều được xác thực chặt chẽ và tự động loại bỏ các trường không hợp lệ. Các truy vấn cơ sở dữ liệu đều được tham số hóa để phòng tránh SQL injection, đồng thời chặn các tên trường đặc biệt có thể làm sai lệch cấu trúc đối tượng JavaScript (như `__proto__`). |
| Chống DoS | Giới hạn tần suất request theo địa chỉ IP (áp dụng mức chặt hơn đối với các tác vụ nhạy cảm như đăng nhập và sinh mã). Trên UserApp, tài khoản sẽ tạm thời bị khóa nếu nhập sai mật khẩu quá nhiều lần. |
| Bảo vệ trình duyệt | Thiết lập các header bảo mật tiêu chuẩn, giới hạn CORS theo tên miền cho phép, ngăn chặn nhúng trang vào iframe và đảm bảo nội dung người dùng nhập luôn được hiển thị dưới dạng văn bản thuần túy để tránh XSS. |
| An toàn khi sinh mã | Dữ liệu cấu hình từ người dùng được làm sạch trước khi đưa vào mã nguồn sinh ra. Khóa ký token (JWT) và mật khẩu database của UserApp được tạo ngẫu nhiên theo từng lần xuất mã; thông tin tài khoản quản trị của UserApp chỉ đóng gói trong file ZIP chứ không lưu lại trên Studio. |

---

## 4. Triển khai và kiểm thử

### 4.1. Công nghệ sử dụng và cấu trúc dự án

**Công nghệ sử dụng**

| Thành phần | Công nghệ |
|---|---|
| Studio Frontend | React, Vite |
| Studio Backend | NestJS, PostgreSQL, Redis |
| Bộ sinh mã nguồn | Handlebars, Prettier |
| UserApp sinh ra | Express, React, Nginx, Docker Compose |
| Kiểm thử | Jest, Vitest |

**Cấu trúc dự án**

```
docker-compose.yml     Khởi chạy PostgreSQL và Redis cho Studio
src/schema/            Định nghĩa Project Schema dùng chung cho frontend và backend
src/backend/
  prisma/              Mô hình dữ liệu của Studio và các file migration
  src/common/          Các lớp bảo vệ chung (xác thực, phân quyền, rate limit, xử lý lỗi)
  src/modules/         Các nhóm API của Studio (tài khoản, dự án, sinh mã, chia sẻ)
  src/schema-validator/ Kiểm tra tính hợp lệ của Project Schema trước khi sinh mã
  src/generator/       Bộ sinh mã nguồn từ schema và template
  src/templates/       Mã nguồn mẫu của UserApp (backend, frontend, Docker)
src/frontend/src/      Giao diện Studio (editor kéo thả, workflow, các màn hình quản lý)
docs/                  Sơ đồ PlantUML và báo cáo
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

### 4.3. Triển khai
Hệ thống hỗ trợ 3 phương thức triển khai (chi tiết được hướng dẫn trong `README.md`):

| Phương thức | Mục đích sử dụng | File cấu hình |
|---|---|---|
| Docker Compose | Chạy nhanh toàn bộ hệ thống trên máy cá nhân | `docker-compose.yml` |
| Kubernetes (minikube) | Thử nghiệm triển khai trên cluster cục bộ | `k8s/*.yaml` |
| Cloud (Render) | Triển khai công khai, tự động cập nhật sau khi CI thành công | `render.yaml` và `.github/workflows/ci.yml` |

Địa chỉ bản chạy thử trên cloud: https://codeflow-frontend-gp7q.onrender.com

### 4.4. Hình ảnh minh họa kết quả

Giao diện **Frontend** của cả Studio lẫn UserApp đều được xây dựng bằng React và Vite, hỗ trợ hiển thị linh hoạt (responsive) trên nhiều kích thước màn hình từ máy tính đến điện thoại.

*Hình 4.1 – Giao diện danh sách dự án trên Studio (máy tính và điện thoại)*

| Máy tính | Điện thoại |
|---|---|
| ![Studio máy tính](../asset/fe_studio_desktop.png) | ![Studio điện thoại](../asset/fe_studio_mobile.png) |

*Hình 4.2 – Giao diện danh sách dữ liệu trên UserApp (máy tính và điện thoại)*

| Máy tính | Điện thoại |
|---|---|
| ![UserApp máy tính](../asset/fe_userapp_desktop.png) | ![UserApp điện thoại](../asset/fe_userapp_mobile.png) |

*Hình 4.3 – Trình thiết kế kéo thả của Studio (tối ưu cho màn hình máy tính)*

![Editor kéo thả](../asset/fe_studio_editor.png)

Phía **Backend** được phát triển trên nền tảng NestJS với các nhóm chức năng đã trình bày ở mục 3.2. Do đặc thù API không có giao diện trực quan và độ dài báo cáo có hạn, nhóm đã viết script kiểm thử (`scripts/demo-api.mjs`) để tự động gọi thử toàn bộ các chức năng — bao gồm cả luồng hợp lệ lẫn các tình huống lỗi (sai mật khẩu, thiếu quyền, dữ liệu không hợp lệ) — và tổng hợp thành bảng kết quả như hình dưới. Chi tiết đặc tả từng endpoint được trình bày trong `docs/api-contract.md`.

*Hình 4.4 – Kết quả chạy script thử toàn bộ chức năng API của Studio*

![Kết quả chạy thử API](../asset/be_api_demo.png)

*Hình 4.5 – Số lượng test của từng nhóm*

![Số lượng test](../asset/test_summary.png)

### 4.5. Kiểm thử tự động và CI trên GitHub
Quy trình kiểm tra tự động chạy mỗi khi có pull request hoặc push code lên nhánh `main`:
- **Build, lint và test:** Thực hiện build, kiểm tra cú pháp và chạy test cho cả schema, frontend và backend.
- **Deploy Render:** Khi push lên `main` và toàn bộ bước kiểm tra đạt yêu cầu, hệ thống tự động gọi Deploy Hook để cập nhật backend và frontend lên Render.

---

## 5. Kết luận

### 5.1. Kết quả đạt được
Đề tài đã xây dựng hoàn chỉnh hệ thống Codeflow Studio cho phép người dùng đi từ bước thiết kế dữ liệu, kéo thả giao diện và vẽ workflow cho tới khi nhận được một ứng dụng hoàn chỉnh có thể chạy ngay bằng Docker.

| Hạng mục | Kết quả chính |
|---|---|
| Nền tảng Studio | Hỗ trợ đầy đủ đăng ký, đăng nhập, phân quyền theo vai trò (`admin`, `staff`, `user`); quản lý dự án có kiểm soát xung đột; hỗ trợ workspace, chia sẻ quyền kèm nhật ký theo dõi và giao diện sáng/tối. |
| Trình thiết kế (Editor) | Cho phép kéo thả 13 loại component (bao gồm container lồng nhau, lưới, thẻ thống kê, biểu đồ); cấu hình nhiều trang; khai báo thực thể và quan hệ; thiết lập phân quyền; vẽ workflow với 8 loại bước; tùy chỉnh giao diện và xem trước bằng dữ liệu mẫu. |
| Bộ sinh mã nguồn | Kiểm tra lỗi và cảnh báo vị trí cụ thể trước khi sinh mã; hỗ trợ xem trước code; xuất file ZIP ổn định và hỗ trợ cả PostgreSQL lẫn MySQL. |
| Ứng dụng sinh ra (UserApp) | Đầy đủ chức năng CRUD kèm phân trang, tìm kiếm, sắp xếp, lọc; hỗ trợ quan hệ giữa các bảng, thống kê, biểu đồ, quản lý người dùng và thực thi workflow thực tế. |
| Bảo mật và phân quyền UserApp | Phân quyền chi tiết theo vai trò và thực thể ở cả backend (trả về lỗi 401/403 nếu gọi API trái phép) lẫn frontend (tự động ẩn các nút không có quyền); tích hợp sẵn các lớp bảo vệ API, giới hạn truy cập và khóa đăng nhập khi sai nhiều lần. |
| Triển khai | UserApp chạy chỉ với một lệnh Docker Compose; Studio vận hành được trên Docker Compose, Kubernetes (minikube) và cloud (Render). |

### 5.2. Hạn chế
- Trình thiết kế chưa hỗ trợ tính năng hoàn tác/làm lại (undo/redo).
- Chưa tích hợp đăng nhập qua tài khoản bên thứ ba (OAuth).
- Chưa hỗ trợ các tác vụ chạy nền, thông báo thời gian thực hoặc hàng đợi tin nhắn (như Kafka).
- Các script khởi chạy UserApp trên Windows và macOS (`start.ps1`, `.bat`) chưa được kiểm thử thực tế trên hai hệ điều hành này.

### 5.3. Hướng phát triển
- Bổ sung tính năng undo/redo để nâng cao trải nghiệm thiết kế trên editor.
- Phát triển thêm các bộ template cho nhiều framework backend/frontend khác nhau.
- Tích hợp đăng nhập OAuth, hệ thống thông báo và xử lý tác vụ bất đồng bộ qua message queue.

### 5.4. Đóng góp nổi bật
1. **Sinh mã nguồn toàn diện từ một bản mô tả duy nhất (`Project Schema`):** Toàn bộ thông tin của ứng dụng (dữ liệu, giao diện, phân quyền, workflow) được gom vào một nơi thay vì lưu rời rạc, nên dễ lưu trữ, chia sẻ và sửa đổi. Từ đó hệ thống sinh ra trọn bộ ứng dụng (frontend, backend và Docker) sẵn sàng khởi chạy bằng một câu lệnh, hỗ trợ cả PostgreSQL lẫn MySQL.
2. **Trình thiết kế kéo thả kết hợp workflow trực quan:** Cho phép người dùng xây dựng giao diện, thiết lập quan hệ dữ liệu và vẽ luồng xử lý trên cùng một môi trường, và dựng ngay giao diện demo để xem trước kết quả mà không cần sinh code.
3. **Triển khai linh hoạt trên nhiều môi trường:** Studio có thể được triển khai trên 3 môi trường: Cloud (Render), Docker Compose và Kubernetes.

---

## Tài liệu tham khảo
- Tài liệu chính thức của các công nghệ sử dụng: NestJS, Prisma, Handlebars, React Flow, dnd-kit, Zustand, Zod và Docker Compose.
