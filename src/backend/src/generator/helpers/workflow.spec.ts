import type { Workflow } from '@codeflow/schema';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { workflowCode } from './workflow';

const conditionsSource = readFileSync(
  join(__dirname, '../../templates/frontend/src/workflows/conditions.ts.hbs'),
  'utf8',
);

interface Ctx {
  values: Record<string, unknown>;
  params?: Record<string, unknown>;
  navigate: (to: string) => void;
  message: (kind: string, text: string) => void;
}

type Api = Record<string, jest.Mock>;

/** Biên dịch code workflow sinh ra rồi chạy với api giả, để kiểm tra hành vi thật thay vì so chuỗi. */
function load(workflows: Workflow[], apis: Record<string, Api>) {
  const conditions = ts.transpileModule(conditionsSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const body = `
    const { matches } = (() => { const exports = {}; ${conditions}; return exports; })();
    function entityApi(name) { if (!apis[name]) throw new Error('Entity "' + name + '" không tồn tại'); return apis[name]; }
    function requireId(v) { if (v === undefined || v === null || v === '') throw new Error('Thiếu id'); return String(v); }
    function errorMessage(e) { return e instanceof Error ? e.message : String(e); }
    ${workflowCode(workflows)}
    return workflows;`;
  const js = ts.transpileModule(
    body.replace(
      /: (WorkflowContext|Promise<void>|unknown|Record<string, \(ctx: WorkflowContext\) => Promise<void>>)/g,
      '',
    ),
    {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    },
  ).outputText;
  return new Function('apis', js)(apis) as Record<
    string,
    (ctx: Ctx) => Promise<void>
  >;
}

const ctx = (over: Partial<Ctx> = {}): Ctx => ({
  values: {},
  navigate: jest.fn(),
  message: jest.fn(),
  ...over,
});

const api = (): Api => ({
  list: jest.fn().mockResolvedValue({ data: [1] }),
  get: jest.fn().mockResolvedValue({ id: '7', status: 'paid' }),
  create: jest.fn().mockResolvedValue({ id: '9', total: 5 }),
  update: jest.fn().mockResolvedValue({}),
  remove: jest.fn().mockResolvedValue(undefined),
});

describe('workflowCode', () => {
  it('create rồi navigate rồi thông báo theo thứ tự cạnh', async () => {
    const orders = api();
    const run = load(
      [
        {
          id: 'wf',
          nodes: [
            {
              id: 'a',
              type: 'callApi',
              config: { entity: 'Order', op: 'create' },
            },
            {
              id: 'b',
              type: 'showMessage',
              config: { kind: 'success', text: 'Đã tạo' },
            },
            { id: 'c', type: 'navigate', config: { to: '/orders' } },
          ],
          edges: [
            { from: 'a', to: 'b' },
            { from: 'b', to: 'c' },
          ],
        },
      ],
      { Order: orders },
    );
    const c = ctx({ values: { total: 5 } });
    await run.wf(c);
    expect(orders.create).toHaveBeenCalledWith({ total: 5 });
    expect(c.message).toHaveBeenCalledWith('success', 'Đã tạo');
    expect(c.navigate).toHaveBeenCalledWith('/orders');
  });

  it('condition rẽ nhánh theo kết quả callApi gần nhất', async () => {
    const orders = api();
    const wf: Workflow = {
      id: 'wf',
      nodes: [
        {
          id: 'a',
          type: 'callApi',
          config: { entity: 'Order', op: 'get', idSource: 'param' },
        },
        {
          id: 'c',
          type: 'condition',
          config: {
            source: 'result',
            field: 'status',
            operator: 'eq',
            value: 'paid',
          },
        },
        {
          id: 't',
          type: 'showMessage',
          config: { kind: 'info', text: 'đã trả' },
        },
        {
          id: 'f',
          type: 'showMessage',
          config: { kind: 'error', text: 'chưa trả' },
        },
      ],
      edges: [
        { from: 'a', to: 'c' },
        { from: 'c', to: 't', branch: 'true' },
        { from: 'c', to: 'f', branch: 'false' },
      ],
    };
    const run = load([wf], { Order: orders });
    const paid = ctx({ params: { id: '7' } });
    await run.wf(paid);
    expect(orders.get).toHaveBeenCalledWith('7');
    expect(paid.message).toHaveBeenCalledWith('info', 'đã trả');

    orders.get.mockResolvedValue({ status: 'new' });
    const unpaid = ctx({ params: { id: '7' } });
    await run.wf(unpaid);
    expect(unpaid.message).toHaveBeenCalledWith('error', 'chưa trả');
    expect(unpaid.message).toHaveBeenCalledTimes(1);
  });

  it('lỗi giữa chừng dừng workflow và báo lỗi; thiếu id cũng là lỗi', async () => {
    const orders = api();
    orders.create.mockRejectedValue(new Error('Máy chủ lỗi'));
    const run = load(
      [
        {
          id: 'wf',
          nodes: [
            {
              id: 'a',
              type: 'callApi',
              config: { entity: 'Order', op: 'create' },
            },
            { id: 'b', type: 'navigate', config: { to: '/x' } },
          ],
          edges: [{ from: 'a', to: 'b' }],
        },
        {
          id: 'del',
          nodes: [
            {
              id: 'a',
              type: 'callApi',
              config: { entity: 'Order', op: 'delete', idSource: 'param' },
            },
          ],
          edges: [],
        },
      ],
      { Order: orders },
    );
    const c = ctx();
    await run.wf(c);
    expect(c.message).toHaveBeenCalledWith('error', 'Máy chủ lỗi');
    expect(c.navigate).not.toHaveBeenCalled();

    const d = ctx();
    await run.del(d);
    expect(orders.remove).not.toHaveBeenCalled();
    expect(d.message).toHaveBeenCalledWith('error', 'Thiếu id');
  });

  it('giá trị người dùng không thoát khỏi chuỗi literal', async () => {
    const hostile = '"); process.exit(1); //`${x}';
    const code = workflowCode([
      {
        id: hostile,
        nodes: [
          {
            id: '*/ evil',
            type: 'showMessage',
            config: { kind: 'x"y', text: hostile },
          },
          {
            id: 'n',
            type: 'callApi',
            config: { entity: hostile, op: '"; evil()' },
          },
        ],
        edges: [{ from: '*/ evil', to: 'n' }],
      },
    ]);
    expect(code).not.toContain('evil()');
    const run = load(
      [
        {
          id: 'h',
          nodes: [{ id: 'm', type: 'showMessage', config: { text: hostile } }],
          edges: [],
        },
      ],
      {},
    );
    const c = ctx();
    await run.h(c);
    expect(c.message).toHaveBeenCalledWith('success', hostile);
  });

  it('workflow rỗng và id lạ không làm hỏng bảng workflows', async () => {
    const run = load([{ id: 'empty', nodes: [], edges: [] }], {});
    await expect(run.empty(ctx())).resolves.toBeUndefined();
  });
});
