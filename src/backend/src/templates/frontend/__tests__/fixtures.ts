import { shopSample, type ComponentNode, type ProjectSchema } from '@codeflow/schema';
import { generate } from '../../../generator/pipeline';
import type { GeneratedFile } from '../../../generator/types';

const node = (
  id: string,
  type: string,
  props: Record<string, unknown> = {},
  rest: Partial<ComponentNode> = {},
): ComponentNode => ({ id, type, props, ...rest });

/**
 * Shop (Customer 1-n Order) kèm trang kéo thả dùng đủ 11 component, có giá trị "khó" trong props
 * (nháy, `</script>`, `${}`, `{{}}`) để kiểm tra chúng không bị nội suy thô vào mã.
 */
export const kitchenSinkSample: ProjectSchema = {
  ...structuredClone(shopSample),
  pages: [
    {
      id: 'p1',
      route: '/overview',
      title: 'Tổng quan',
      requireRole: [],
      components: [
        node('c1', 'Heading', { text: 'Tổng quan "shop" </script> ${x} {{y}}', level: 1 }),
        node('c2', 'Text', { content: "It's `text`", size: 'lg', weight: 'bold' }),
        node(
          'c3',
          'Container',
          { direction: 'row', gap: 8, align: 'center', wrap: true },
          {
            children: [
              node('c4', 'Input', { label: 'Tên', placeholder: 'Nhập', type: 'email', bindField: 'name' }),
              node('c5', 'Select', { label: 'Loại', options: ['A', 'B "quoted"'], bindField: 'kind' }),
              node('c6', 'Select', { label: 'Khách', entity: 'Customer', bindField: 'customerId' }),
              node('c7', 'Checkbox', { label: 'Đồng ý', bindField: 'agree' }),
              node('c8', 'Button', { text: 'Gửi', variant: 'secondary' }, { events: { onClick: 'wf1' } }),
            ],
          },
        ),
        node(
          'c9',
          'Grid',
          { columns: 3, gap: 12, align: 'start' },
          {
            children: [
              node('c10', 'Card', { title: 'Đơn hàng' }, {
                children: [
                  node('c11', 'Table', { entity: 'Order', columns: ['code', 'customer', 'total', 'status'], pageSize: 5, actions: ['edit', 'delete'], filterFields: ['code', 'customer', 'total', 'status', 'createdAt'] }, { events: { onRowClick: 'wf1' } }),
                ],
              }),
              node('c12', 'Card', { title: 'Thêm đơn' }, {
                children: [node('c13', 'Form', { entity: 'Order', mode: 'create', submitText: 'Tạo' }, { events: { onSubmit: 'wf1' } })],
              }),
              node('c15', 'Stat', { entity: 'Order', metric: 'count', label: 'Số đơn' }),
              node('c16', 'Stat', { entity: 'Order', metric: 'sum', field: 'total', label: 'Doanh thu', filterField: 'status', filterValue: 'paid' }),
              node('c14', 'Table', { entity: 'Customer', columns: ['name', 'email'] }),
              node('c17', 'Chart', { entity: 'Order', groupBy: 'status', metric: 'count', chartType: 'bar', title: 'Đơn theo "trạng thái" </script> ${x}' }),
              node('c18', 'Chart', { entity: 'Order', groupBy: 'customer', metric: 'sum', field: 'total', chartType: 'pie', filterField: 'status', filterValue: 'paid' }),
              node('c19', 'Chart', { entity: 'Order', groupBy: 'status', chartType: 'line' }),
            ],
          },
        ),
      ],
    },
    {
      id: 'p2',
      route: '/edit-order/:id',
      title: 'Sửa đơn',
      requireRole: ['admin'],
      components: [node('d1', 'Form', { entity: 'Order', mode: 'edit', submitText: 'Cập nhật' })],
    },
    {
      id: 'p3',
      route: '/orders',
      title: 'Trùng route entity',
      requireRole: [],
      components: [node('e1', 'Text', { content: 'bị bỏ qua' })],
    },
    {
      id: 'p5',
      route: '/dashboard',
      title: 'Dashboard',
      requireRole: [],
      // chạy workflow khi mở trang
      events: { onLoad: 'wf2' },
      components: [node('s1', 'Chart', { entity: 'Order', groupBy: 'status', title: 'Đơn' })],
    },
    {
      id: 'p4',
      route: '/empty',
      title: 'Trống',
      requireRole: [],
      components: [],
    },
  ],
  workflows: [
    {
      id: 'wf1',
      nodes: [
        { id: 'n1', type: 'callApi', config: { entity: 'Order', op: 'create' } },
        { id: 'n2', type: 'navigate', config: { to: '/orders' } },
      ],
      edges: [{ from: 'n1', to: 'n2' }],
    },
    {
      // dùng đủ node mới, kèm chuỗi "khó" trong văn bản
      id: 'wf2',
      nodes: [
        { id: 'a', type: 'callApi', config: { entity: 'Order', op: 'list', saveAs: 'orders' } },
        { id: 'b', type: 'forEach', config: { list: 'vars.orders' } },
        { id: 'c', type: 'setVariable', config: { name: 'sum', mode: 'add', value: '{{item.total}}' } },
        { id: 'd', type: 'confirm', config: { text: 'Tổng {{vars.sum}} "đồng" </script> ${x}, tiếp tục?' } },
        { id: 'e', type: 'delay', config: { ms: 10 } },
        { id: 'f', type: 'showMessage', config: { text: 'Xong: {{vars.sum}}' } },
        { id: 'g', type: 'callApi', config: { entity: 'Order', op: 'create', payload: ['code=DH-{{vars.sum}}', 'total={{vars.sum}}'] } },
      ],
      edges: [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c', branch: 'body' },
        { from: 'b', to: 'd', branch: 'done' },
        { from: 'd', to: 'e', branch: 'true' },
        { from: 'e', to: 'f' },
      ],
    },
  ],
};

/** Sinh file qua pipeline thật (có validate) */
export async function generateWithoutValidation(schema: ProjectSchema): Promise<GeneratedFile[]> {
  return generate(schema);
}
