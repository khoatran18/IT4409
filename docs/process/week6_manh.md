# Tuần 6 · Manh: toast workflow, giao diện UserApp và tài liệu frontend

Người thực hiện: Manh. Đối chiếu phần `week6/manh` trong `codeflow-studio`; chuyển sang nhánh `feature/manh-workflow` của IT4409.

## Phạm vi chuyển

- Tách `MessageProvider` khỏi `PageStateProvider` và đặt ở `AppLayout`, để toast của workflow còn hiển thị sau khi chuyển route.
- Thêm stylesheet chung cho app sinh ra: nền, chữ, màu nhấn, nút, form control, bảng và trạng thái lỗi.
- Viết lại `src/frontend/README.md` theo đúng cấu trúc frontend đang có trong IT4409; thêm hướng dẫn mở rộng component và preview.

## Khác biệt khi chuyển repo

README của repo gốc nhắc tới một số thư mục không có trong frontend IT4409, nên README đích được viết theo cấu trúc thực tế của repo nộp.

Phần test và snapshot của repo gốc không được chuyển nguyên trạng vì danh sách file generator của hai repo khác nhau. Khi cập nhật test ở IT4409, cần bổ sung `frontend/src/styles.css` vào danh sách file sinh ra.

## Kiểm chứng

Tài liệu tuần 6 của repo gốc ghi nhận lint, test, build app sinh ra và kiểm tay trên Chrome đều pass. Trong repo IT4409, test chưa được chạy; kết quả ở repo gốc không phải kết quả kiểm chứng cho nhánh này.

Các trang tài khoản, Stat và bộ lọc từ tuần 5 vẫn cần API/backend templates tương ứng trước khi app sinh ra hoạt động end-to-end; xem `docs/process/week5_manh.md`.