import { describe, expect, it } from 'vitest';
import { inventorySample } from './samples';
import { unknownValueRefs, workflowValueNames } from './workflow-values';
import type { ProjectSchema, Workflow } from './project-schema';

const clone = (): ProjectSchema => structuredClone(inventorySample);
const wf = (project: ProjectSchema, id: string): Workflow => project.workflows.find((w) => w.id === id)!;

describe('tên values của workflow', () => {
  it('workflow gắn vào nút, ô nhập: lấy các bindField có trên trang', () => {
    const project = clone();
    expect(workflowValueNames(project, 'quick-add').sort()).toEqual(['category', 'categoryRef', 'inStock', 'name', 'price', 'sku']);
  });

  it('onRowClick của Table và hook entity: lấy field của entity kèm id, createdAt, updatedAt', () => {
    const project = clone();
    expect(workflowValueNames(project, 'show-product')).toEqual(expect.arrayContaining(['id', 'name', 'sku', 'quantity', 'createdAt']));
    expect(workflowValueNames(project, 'log-create')).toEqual(expect.arrayContaining(['id', 'name', 'quantity']));
  });

  it('workflow gắn ở nhiều nơi: tên hợp lệ là hợp của các nơi', () => {
    const project = clone();
    const page = project.pages.find((p) => p.id === 'quick-add')!;
    page.events = { onLoad: 'show-product' };
    const names = workflowValueNames(project, 'show-product');
    expect(names).toEqual(expect.arrayContaining(['sku', 'quantity', 'categoryRef']));
  });

  it('chưa gắn ở đâu thì không có tên nào và không báo gì', () => {
    const project = clone();
    project.workflows.push({ id: 'orphan', nodes: [{ id: 'n1', type: 'showMessage', config: { text: '{{values.zzz}}' } }], edges: [] });
    expect(workflowValueNames(project, 'orphan')).toEqual([]);
    expect(unknownValueRefs(project, wf(project, 'orphan'))).toEqual([]);
  });
});

describe('tham chiếu values không có nơi cung cấp', () => {
  it('mẫu inventory không có tham chiếu sai', () => {
    const project = clone();
    for (const workflow of project.workflows) expect(unknownValueRefs(project, workflow)).toEqual([]);
  });

  it('gõ nhầm tên trong payload, thông báo và Condition', () => {
    const project = clone();
    const flow = wf(project, 'quick-add');
    flow.nodes[0].config.payload = ['name={{values.nmae}}', 'sku={{values.sku}}'];
    flow.nodes[1].config.text = 'Đã thêm {{values.ten}}';
    flow.nodes[2].config.field = 'categoryy';
    const refs = unknownValueRefs(project, flow);
    expect(refs.map((r) => `${r.nodeId}:${r.prop}:${r.name}`)).toEqual(['n1:payload:nmae', 'n2:text:ten', 'n3:field:categoryy']);
  });

  it('get, update, delete dùng values.id thì trang phải có ô bindField là id', () => {
    const project = clone();
    project.workflows.push({ id: 'upd', nodes: [{ id: 'n1', type: 'callApi', config: { entity: 'Product', op: 'update', idSource: 'values', payload: ['price={{values.price}}'] } }], edges: [] });
    project.pages.find((p) => p.id === 'quick-add')!.events = { onLoad: 'upd' };
    expect(unknownValueRefs(project, wf(project, 'upd')).map((r) => r.name)).toEqual(['id']);
    // dùng id của dòng bấm trong bảng thì không phải khai báo gì
    expect(unknownValueRefs(project, { id: 'upd', nodes: [{ id: 'n1', type: 'callApi', config: { entity: 'Product', op: 'delete', idSource: 'param' } }], edges: [] })).toEqual([]);
  });

  it('chỉ đếm values, không đụng vars, result, item', () => {
    const project = clone();
    const flow = wf(project, 'quick-add');
    flow.nodes[1].config.text = '{{vars.created.name}} {{result.id}} {{params.id}}';
    expect(unknownValueRefs(project, flow)).toEqual([]);
  });
});
