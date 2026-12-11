import type { ProjectSchema } from './project-schema';

/** Schema mẫu 1: quản lý sinh viên (Postgres). */
export const schoolAdminSample: ProjectSchema = {
  meta: { name: 'school-admin', version: 1, database: 'postgres' },
  entities: [
    {
      name: 'Student',
      ownerOnly: false,
      fields: [
        { name: 'name', type: 'string', required: true },
        { name: 'email', type: 'string', unique: true },
        { name: 'age', type: 'number' },
      ],
    },
  ],
  roles: ['admin', 'user'],
  auth: { allowSelfRegister: false },
  permissions: { Student: { admin: 'CRUD', user: 'R' } },
  pages: [
    {
      id: 'p1',
      route: '/students',
      title: 'Sinh viên',
      requireRole: ['admin', 'user'],
      components: [
        {
          id: 'c1',
          type: 'Table',
          props: { entity: 'Student', columns: ['name', 'email', 'age'], pageSize: 10 },
        },
        { id: 'c2', type: 'Button', props: { text: 'Thêm' }, events: { onClick: 'wf1' } },
      ],
    },
  ],
  workflows: [{ id: 'wf1', nodes: [{ id: 'n1', type: 'navigate', config: { to: '/students/new' } }], edges: [] }],
};

/** Schema mẫu 2: quản lý kho (Postgres), phủ đủ kiểu field, enum, default, ownerOnly và số nhiều bất quy tắc. */
export const inventorySample: ProjectSchema = {
  meta: { name: 'inventory', version: 1, database: 'postgres' },
  entities: [
    {
      name: 'Product',
      ownerOnly: false,
      // hook phía server: tự ghi nhật ký kho vào StockLog khi tạo, sửa, xóa sản phẩm
      hooks: { afterCreate: 'log-create', afterUpdate: 'log-update', afterDelete: 'log-delete' },
      fields: [
        { name: 'name', type: 'string', required: true },
        { name: 'sku', type: 'string', required: true, unique: true },
        { name: 'description', type: 'text' },
        { name: 'price', type: 'number', required: true },
        { name: 'quantity', type: 'number', required: true, default: 0 },
        {
          name: 'category',
          type: 'enum',
          options: ['Electronics', 'Clothing', 'Food', 'Other'],
          default: 'Other',
        },
        { name: 'inStock', type: 'boolean', default: true },
        { name: 'releasedAt', type: 'date' },
      ],
    },
    {
      name: 'Category',
      ownerOnly: false,
      fields: [{ name: 'title', type: 'string', required: true, unique: true }],
    },
    {
      name: 'Supplier',
      ownerOnly: true,
      fields: [
        { name: 'companyName', type: 'string', required: true },
        { name: 'active', type: 'boolean', required: true, default: true },
      ],
    },
    {
      name: 'StockLog',
      ownerOnly: false,
      fields: [
        { name: 'note', type: 'string', required: true },
        { name: 'quantity', type: 'number' },
      ],
    },
  ],
  roles: ['admin', 'user', 'manager'],
  auth: { allowSelfRegister: true },
  permissions: {
    Product: { admin: 'CRUD', manager: 'CRU', user: 'R' },
    Supplier: { admin: 'CRUD', manager: 'R' },
  },
  pages: [
    {
      id: 'products',
      route: '/products',
      title: 'Sản phẩm',
      requireRole: ['admin', 'manager', 'user'],
      // mở trang thì cảnh báo số sản phẩm sắp hết hàng
      events: { onLoad: 'low-stock' },
      components: [
        { id: 'products-heading', type: 'Heading', props: { text: 'Kho hàng' } },
        {
          id: 'products-table',
          type: 'Table',
          props: { entity: 'Product', columns: ['name', 'sku', 'price', 'quantity', 'category'] },
        },
        {
          id: 'products-add',
          type: 'Button',
          props: { text: 'Thêm sản phẩm' },
          events: { onClick: 'go-new-product' },
        },
        {
          id: 'products-purge',
          type: 'Button',
          props: { text: 'Dọn sản phẩm hết hàng', variant: 'secondary' },
          events: { onClick: 'purge-empty' },
        },
      ],
    },
    {
      id: 'new-product',
      route: '/products/new',
      title: 'Thêm sản phẩm',
      requireRole: ['admin', 'manager'],
      components: [{ id: 'product-form', type: 'Form', props: { entity: 'Product', mode: 'create' } }],
    },
    {
      id: 'dashboard',
      route: '/dashboard',
      title: 'Dashboard',
      requireRole: ['admin', 'manager'],
      components: [
        { id: 'dashboard-heading', type: 'Heading', props: { text: 'Tổng quan kho hàng' } },
        {
          id: 'dashboard-stats',
          type: 'Container',
          props: { direction: 'row', gap: 16, wrap: true },
          children: [
            { id: 'stat-count', type: 'Stat', props: { entity: 'Product', metric: 'count', label: 'Tổng số sản phẩm' } },
            { id: 'stat-value', type: 'Stat', props: { entity: 'Product', metric: 'sum', field: 'price', label: 'Tổng giá niêm yết' } },
            { id: 'stat-stock', type: 'Stat', props: { entity: 'Product', metric: 'sum', field: 'quantity', label: 'Tổng tồn kho' } },
          ],
        },
        {
          id: 'chart-category',
          type: 'Chart',
          props: { entity: 'Product', groupBy: 'category', metric: 'count', chartType: 'bar', title: 'Số sản phẩm theo loại' },
        },
        {
          id: 'chart-stock',
          type: 'Chart',
          props: { entity: 'Product', groupBy: 'category', metric: 'sum', field: 'quantity', chartType: 'pie', title: 'Tồn kho theo loại' },
        },
        {
          id: 'chart-release',
          type: 'Chart',
          props: { entity: 'Product', groupBy: 'releasedAt', metric: 'count', chartType: 'line', title: 'Sản phẩm phát hành theo tháng' },
        },
      ],
    },
  ],
  workflows: [
    {
      id: 'go-new-product',
      nodes: [{ id: 'n1', type: 'navigate', config: { to: '/products/new' } }],
      edges: [],
    },
    {
      // đếm sản phẩm có tồn kho dưới 30 rồi cảnh báo (For each + Set variable + Condition + nội suy)
      id: 'low-stock',
      nodes: [
        { id: 'n1', type: 'callApi', config: { entity: 'Product', op: 'list' } },
        { id: 'n2', type: 'forEach', config: { list: 'result' } },
        { id: 'n3', type: 'condition', config: { source: 'item', field: 'quantity', operator: 'lt', value: '30' } },
        { id: 'n4', type: 'setVariable', config: { name: 'low', mode: 'add', value: '1' } },
        { id: 'n5', type: 'condition', config: { source: 'vars', field: 'low', operator: 'gt', value: '0' } },
        { id: 'n6', type: 'showMessage', config: { kind: 'info', text: 'Có {{vars.low}} sản phẩm sắp hết hàng (tồn kho dưới 30)' } },
      ],
      edges: [
        { from: 'n1', to: 'n2' },
        { from: 'n2', to: 'n3', branch: 'body' },
        { from: 'n3', to: 'n4', branch: 'true' },
        { from: 'n2', to: 'n5', branch: 'done' },
        { from: 'n5', to: 'n6', branch: 'true' },
      ],
    },
    {
      // Hook phía server (chạy trên backend của app sinh ra, không dùng cho giao diện)
      id: 'log-create',
      nodes: [
        { id: 'n1', type: 'callApi', config: { entity: 'StockLog', op: 'create', payload: ['note=Thêm sản phẩm {{values.name}}', 'quantity={{values.quantity}}'] } },
      ],
      edges: [],
    },
    {
      // chỉ ghi nhật ký cảnh báo khi tồn kho dưới 10
      id: 'log-update',
      nodes: [
        { id: 'n1', type: 'condition', config: { field: 'quantity', operator: 'lt', value: '10' } },
        { id: 'n2', type: 'callApi', config: { entity: 'StockLog', op: 'create', payload: ['note=Tồn kho thấp: {{values.name}}', 'quantity={{values.quantity}}'] } },
      ],
      edges: [{ from: 'n1', to: 'n2', branch: 'true' }],
    },
    {
      id: 'log-delete',
      nodes: [
        { id: 'n1', type: 'callApi', config: { entity: 'StockLog', op: 'create', payload: ['note=Xóa sản phẩm {{values.name}} (#{{params.id}})', 'quantity=0'] } },
      ],
      edges: [],
    },
    {
      // hỏi xác nhận rồi xóa từng sản phẩm hết hàng (Confirm + For each + idSource item)
      id: 'purge-empty',
      nodes: [
        { id: 'n1', type: 'confirm', config: { text: 'Xóa mọi sản phẩm hết hàng (tồn kho bằng 0)?' } },
        { id: 'n2', type: 'callApi', config: { entity: 'Product', op: 'list' } },
        { id: 'n3', type: 'forEach', config: { list: 'result' } },
        { id: 'n4', type: 'condition', config: { source: 'item', field: 'quantity', operator: 'eq', value: '0' } },
        { id: 'n5', type: 'callApi', config: { entity: 'Product', op: 'delete', idSource: 'item' } },
        { id: 'n6', type: 'showMessage', config: { text: 'Đã dọn xong sản phẩm hết hàng' } },
      ],
      edges: [
        { from: 'n1', to: 'n2', branch: 'true' },
        { from: 'n2', to: 'n3' },
        { from: 'n3', to: 'n4', branch: 'body' },
        { from: 'n4', to: 'n5', branch: 'true' },
        { from: 'n3', to: 'n6', branch: 'done' },
      ],
    },
  ],
};

/** Schema mẫu 3: có quan hệ nhiều-một (Order.customer → Customer). */
export const shopSample: ProjectSchema = {
  meta: { name: 'shop-admin', version: 1, database: 'postgres' },
  entities: [
    {
      name: 'Customer',
      ownerOnly: false,
      displayField: 'name',
      fields: [
        { name: 'name', type: 'string', required: true },
        { name: 'email', type: 'string', unique: true },
      ],
    },
    {
      name: 'Order',
      ownerOnly: false,
      fields: [
        { name: 'code', type: 'string', required: true, unique: true },
        { name: 'customer', type: 'ref', entity: 'Customer', required: true },
        { name: 'total', type: 'number', required: true },
        { name: 'status', type: 'enum', options: ['new', 'paid', 'shipped'], default: 'new' },
      ],
    },
  ],
  roles: ['admin', 'user'],
  auth: { allowSelfRegister: false },
  permissions: {
    Customer: { admin: 'CRUD', user: 'R' },
    Order: { admin: 'CRUD', user: 'R' },
  },
  pages: [],
  workflows: [],
};
