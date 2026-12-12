// [CodeFlow · frontend Studio]
// Khai báo 13 component kéo thả (Text, Heading, Button, Input, Select, Checkbox, Container, Grid,
// Card, Table, Form, Stat, Chart): prop, sự kiện, chỉ dẫn hiện ở Palette.

import { register } from './registry'

register({
  type: 'Text',
  description: "Một dòng chữ thường. VD: ghi chú \"Giá đã gồm VAT\".",
  label: 'Text',
  category: 'Basic',
  props: {
    content: { type: 'string', default: 'Text' },
    size: { type: 'enum', options: ['sm', 'md', 'lg'], default: 'md' },
    weight: { type: 'enum', options: ['normal', 'bold'], default: 'normal' },
  },
  events: [],
  template: 'src/components/Text.tsx.hbs',
})

register({
  type: 'Heading',
  description: "Tiêu đề lớn; level 1 to nhất, 6 nhỏ nhất. VD: \"Kho hàng\" đầu trang.",
  label: 'Heading',
  category: 'Basic',
  props: {
    text: { type: 'string', default: 'Tiêu đề' },
    level: { type: 'number', default: 2 },
  },
  events: [],
  template: 'src/components/Heading.tsx.hbs',
})

register({
  type: 'Button',
  description: "Nút bấm, tự nó không làm gì: gắn workflow vào onClick. VD: nút \"Dọn sản phẩm hết hàng\" chạy workflow xóa.",
  label: 'Button',
  category: 'Basic',
  props: {
    text: { type: 'string', default: 'Button' },
    variant: { type: 'enum', options: ['primary', 'secondary'], default: 'primary' },
    disabled: { type: 'boolean', default: false },
  },
  events: ['onClick'],
  template: 'src/components/Button.tsx.hbs',
})

register({
  type: 'Input',
  description: "Ô nhập chữ, số, email hoặc mật khẩu. Giá trị lưu vào biến của trang theo bindField, workflow đọc bằng {{values.tên}}. Không tự gọi API. VD: ô \"Tên sản phẩm\" + nút Thêm.",
  label: 'Input',
  category: 'Basic',
  props: {
    label: { type: 'string' },
    placeholder: { type: 'string' },
    type: { type: 'enum', options: ['text', 'number', 'password', 'email'], default: 'text' },
    bindField: { type: 'string', help: "Tên biến của trang để lưu giá trị gõ vào, ví dụ name. Workflow đọc lại bằng {{values.name}}. Để trống thì chỉ là ô nhập tạm, không lưu." },
  },
  events: ['onChange'],
  template: 'src/components/Input.tsx.hbs',
})

register({
  type: 'Select',
  description: "Ô chọn một giá trị. Điền options (danh sách cố định) hoặc chọn entity (lấy bản ghi thật từ API). Kết quả lưu vào bindField. VD: chọn loại hàng.",
  label: 'Select',
  category: 'Basic',
  props: {
    label: { type: 'string' },
    options: { type: 'stringList', help: "Mỗi dòng một lựa chọn cố định (VD: Electronics). Để trống rồi chọn entity bên dưới nếu muốn lấy danh sách từ dữ liệu thật." },
    entity: { type: 'entityRef', help: "Chỉ dùng khi options để trống: ô chọn tải bản ghi của entity này qua API đọc, hiện theo displayField, giá trị lưu là id bản ghi." },
    bindField: { type: 'string', help: "Tên biến của trang để lưu lựa chọn, workflow đọc bằng {{values.tên}}." },
  },
  events: ['onChange'],
  template: 'src/components/Select.tsx.hbs',
})

register({
  type: 'Checkbox',
  description: "Ô đánh dấu có/không, lưu true hoặc false vào bindField. VD: \"Còn hàng\".",
  label: 'Checkbox',
  category: 'Basic',
  props: {
    label: { type: 'string' },
    bindField: { type: 'string', help: "Tên biến của trang để lưu true/false, workflow đọc bằng {{values.tên}}." },
  },
  events: ['onChange'],
  template: 'src/components/Checkbox.tsx.hbs',
})

register({
  type: 'Container',
  description: "Khung vô hình xếp con thành hàng ngang hoặc cột dọc. Khác Grid: ô rộng theo nội dung, không chia đều. VD: 2 nút cạnh nhau.",
  label: 'Container',
  category: 'Layout',
  props: {
    direction: { type: 'enum', options: ['column', 'row'], default: 'column' },
    gap: { type: 'number', default: 16 },
    align: { type: 'enum', options: ['start', 'center', 'end', 'stretch'], default: 'stretch' },
    wrap: { type: 'boolean', default: false },
  },
  events: [],
  container: true,
  template: 'src/components/Container.tsx.hbs',
})

register({
  type: 'Grid',
  description: "Chia lưới 1 đến 4 cột bằng nhau, hết cột thì xuống hàng. Khác Container: các ô luôn đều nhau. VD: 3 thẻ thống kê đều nhau.",
  label: 'Grid',
  category: 'Layout',
  props: {
    columns: { type: 'number', default: 2, min: 1, max: 4 },
    gap: { type: 'number', default: 16 },
    align: { type: 'enum', options: ['start', 'center', 'end', 'stretch'], default: 'stretch' },
  },
  events: [],
  container: true,
  template: 'src/components/Grid.tsx.hbs',
})

register({
  type: 'Card',
  description: "Khung có viền, bo góc (góc tròn mềm) và tiêu đề, xếp con theo chiều dọc. Khác hai cái kia: nhìn thấy được. VD: nhóm \"Thông tin liên hệ\".",
  label: 'Card',
  category: 'Layout',
  props: {
    title: { type: 'string' },
  },
  events: [],
  container: true,
  template: 'src/components/Card.tsx.hbs',
})

register({
  type: 'Table',
  description: "Bảng dữ liệu của một entity. Tự gọi API đọc (danh sách, tìm kiếm, sắp xếp, phân trang). Nút Sửa/Xóa chỉ hiện khi bạn tick actions VÀ role có quyền U/D.",
  label: 'Table',
  category: 'Data',
  props: {
    entity: { type: 'entityRef', required: true },
    columns: { type: 'fieldList', required: true, help: "Cột nào hiện trong bảng. Dữ liệu lấy từ API đọc của entity." },
    pageSize: { type: 'number', default: 10, help: "Số dòng mỗi trang; bấm trang sau thì gọi API lấy tiếp." },
    actions: { type: 'stringList', choices: ['edit', 'delete'], default: ['edit', 'delete'], help: "Nút Sửa/Xóa trên mỗi dòng. Nút chỉ hiện khi bạn tick ở đây VÀ role đang đăng nhập có quyền U/D trong tab Roles." },
    filterFields: { type: 'fieldList', includeSystem: true, help: "Mỗi field tick ở đây thành một ô lọc riêng phía trên bảng: enum và boolean là danh sách chọn, số và ngày là khoảng từ-đến, ref là ô chọn bản ghi, chữ là ô gõ. Chỉ thấy khi chạy app (Xem trước hoặc zip), canvas chỉ vẽ bảng mẫu." },
  },
  events: ['onRowClick'],
  template: 'src/components/Table.tsx.hbs',
})

register({
  type: 'Form',
  description: "Form thêm hoặc sửa bản ghi của một entity. Tự gọi API tạo (create) hoặc sửa (edit) và kiểm tra dữ liệu. VD: form \"Thêm sản phẩm\".",
  label: 'Form',
  category: 'Data',
  props: {
    entity: { type: 'entityRef', required: true },
    mode: { type: 'enum', options: ['create', 'edit'], default: 'create', help: "create gọi API tạo bản ghi mới; edit tải bản ghi theo id trên đường dẫn rồi gọi API sửa." },
    submitText: { type: 'string', default: 'Lưu' },
  },
  events: ['onSubmit'],
  template: 'src/components/Form.tsx.hbs',
})

register({
  type: 'Stat',
  description: "Thẻ một con số: đếm, tổng, trung bình, nhỏ nhất, lớn nhất của một entity. Gọi API thống kê. VD: \"Tổng tồn kho\".",
  label: 'Stat',
  category: 'Data',
  props: {
    entity: { type: 'entityRef', required: true },
    metric: { type: 'enum', options: ['count', 'sum', 'avg', 'min', 'max'], default: 'count' },
    field: { type: 'field', numeric: true },
    label: { type: 'string' },
    filterField: { type: 'field', includeSystem: true, help: "Tùy chọn: chỉ tính các bản ghi có field này bằng filterValue. VD: field inStock, giá trị true." },
    filterValue: { type: 'string' },
  },
  events: [],
  template: 'src/components/Stat.tsx.hbs',
})

register({
  type: 'Chart',
  description: "Biểu đồ cột, tròn hoặc đường, gom nhóm theo một field. Gọi API thống kê theo nhóm. VD: số sản phẩm theo loại.",
  label: 'Chart',
  category: 'Data',
  props: {
    entity: { type: 'entityRef', required: true },
    groupBy: {
      type: 'field',
      required: true,
      kinds: ['enum', 'ref', 'boolean', 'string', 'date'],
      help: 'Field dùng để gom nhóm. Field ngày được gom theo tháng.',
    },
    metric: { type: 'enum', options: ['count', 'sum', 'avg', 'min', 'max'], default: 'count' },
    field: { type: 'field', numeric: true, help: 'Field số để tính; bỏ trống khi metric là count.' },
    chartType: { type: 'enum', options: ['bar', 'pie', 'line'], default: 'bar' },
    title: { type: 'string' },
    filterField: { type: 'field', includeSystem: true },
    filterValue: { type: 'string' },
  },
  events: [],
  template: 'src/components/Chart.tsx.hbs',
})
