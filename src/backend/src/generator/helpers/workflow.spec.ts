import type { Entity, Workflow } from '@codeflow/schema';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { workflowCode } from './workflow';

/** Runtime dùng chung chép vào app sinh ra; bỏ `export` để gộp chung một script với code workflow. */
const runtimeSource = readFileSync(
  join(__dirname, '../../templates/frontend/src/workflows/runtime.ts.raw'),
  'utf8',
).replace(/^export /gm, '');

interface Ctx {
  values: Record<string, unknown>;
  params?: Record<string, unknown>;
  navigate: (to: string) => void;
  message: (kind: string, text: string) => void;
  confirm: (text: string) => Promise<boolean>;
}

type Api = Record<string, jest.Mock>;

/**
 * Ghép runtime + hàm hỗ trợ của `workflows/index.ts` + code workflow sinh ra thành một script TypeScript,
 * biên dịch rồi chạy với api giả, để kiểm tra hành vi thật thay vì so chuỗi.
 */
function load(
  workflows: Workflow[],
  apis: Record<string, Api>,
  entities: Entity[] = [],
) {
  const source = `
    ${runtimeSource}
    interface WorkflowContext { values: Record<string, unknown>; params?: Record<string, unknown>; navigate: (to: string) => void; message: (kind: string, text: string) => void; confirm: (text: string) => Promise<boolean> }
    declare const apis: Record<string, any>;
    function entityApi(name: string) { if (!apis[name]) throw new Error('Entity "' + name + '" không tồn tại'); return apis[name]; }
    function requireId(v: unknown): string { if (v === undefined || v === null || v === '') throw new Error('Thiếu id'); return String(v); }
    function errorMessage(e: unknown): string { return e instanceof Error ? e.message : String(e); }
    ${workflowCode(workflows, entities)}
    return workflows;`;
  const js = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return new Function('apis', js)(apis) as Record<
    string,
    (ctx: Ctx) => Promise<void>
  >;
}

const ctx = (over: Partial<Ctx> = {}): Ctx => ({
  values: {},
  navigate: jest.fn(),
  message: jest.fn(),
  confirm: jest.fn().mockResolvedValue(true),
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

describe('workflowCode: nội suy, biến và Call API nâng cao', () => {
  const wf = (
    nodes: Workflow['nodes'],
    edges: Workflow['edges'] = [],
  ): Workflow[] => [{ id: 'wf', nodes, edges }];
  const chain = (ids: string[]): Workflow['edges'] =>
    ids.slice(1).map((to, i) => ({ from: ids[i], to }));

  it('thông báo chèn values, result và vars; saveAs lưu kết quả vào vars', async () => {
    const orders = api();
    const run = load(
      wf(
        [
          {
            id: 'a',
            type: 'callApi',
            config: { entity: 'Order', op: 'create', saveAs: 'created' },
          },
          {
            id: 'b',
            type: 'showMessage',
            config: {
              text: '{{values.name}} #{{result.id}} / {{vars.created.total}}',
            },
          },
        ],
        chain(['a', 'b']),
      ),
      { Order: orders },
    );
    const c = ctx({ values: { name: 'An' } });
    await run.wf(c);
    expect(c.message).toHaveBeenCalledWith('success', 'An #9 / 5');
  });

  const orderEntity: Entity = {
    name: 'Order',
    ownerOnly: false,
    fields: [
      { name: 'title', type: 'string' },
      { name: 'total', type: 'number' },
      { name: 'paid', type: 'boolean' },
      { name: 'customer', type: 'ref', entity: 'Customer' },
    ],
  };

  it('payload ép kiểu number/boolean theo field của entity, chuỗi và ref giữ nguyên', async () => {
    const orders = api();
    const run = load(
      wf([
        {
          id: 'a',
          type: 'callApi',
          config: {
            entity: 'Order',
            op: 'create',
            payload: [
              'title=007',
              'total={{values.t}}',
              'paid=true',
              'customerId={{values.c}}',
              'total2=x',
            ],
          },
        },
      ]),
      { Order: orders },
      [orderEntity],
    );
    await run.wf(ctx({ values: { t: '12.5', c: 'c1' } }));
    expect(orders.create).toHaveBeenCalledWith({
      title: '007',
      total: 12.5,
      paid: true,
      customerId: 'c1',
      total2: 'x',
    });
  });

  it('payload ánh xạ chỉ gửi field được ánh xạ và giữ kiểu số', async () => {
    const orders = api();
    const run = load(
      wf([
        {
          id: 'a',
          type: 'callApi',
          config: {
            entity: 'Order',
            op: 'create',
            payload: ['title=Mua {{values.t}}', 'qty={{values.q}}'],
          },
        },
      ]),
      { Order: orders },
    );
    await run.wf(ctx({ values: { t: 'Bút', q: 3, other: 1 } }));
    expect(orders.create).toHaveBeenCalledWith({ title: 'Mua Bút', qty: 3 });
  });

  it('idSource result dùng id của kết quả trước; idSource lạ rơi về values', async () => {
    const orders = api();
    const run = load(
      wf(
        [
          {
            id: 'a',
            type: 'callApi',
            config: { entity: 'Order', op: 'create' },
          },
          {
            id: 'b',
            type: 'callApi',
            config: {
              entity: 'Order',
              op: 'update',
              idSource: 'result',
              payload: ['total=1'],
            },
          },
          {
            id: 'c',
            type: 'callApi',
            config: { entity: 'Order', op: 'get', idSource: '"; evil()' },
          },
        ],
        chain(['a', 'b', 'c']),
      ),
      { Order: orders },
      [orderEntity],
    );
    await run.wf(ctx({ values: { id: 'v1' } }));
    expect(orders.update).toHaveBeenCalledWith('9', { total: 1 });
    expect(orders.get).toHaveBeenCalledWith('v1');
  });

  it('list gán result là mảng bản ghi', async () => {
    const orders = api();
    const run = load(
      wf(
        [
          { id: 'a', type: 'callApi', config: { entity: 'Order', op: 'list' } },
          {
            id: 'b',
            type: 'showMessage',
            config: { text: '{{result.length}}' },
          },
        ],
        chain(['a', 'b']),
      ),
      { Order: orders },
    );
    const c = ctx();
    await run.wf(c);
    expect(c.message).toHaveBeenCalledWith('success', '1');
  });

  it('setVariable set/add/append và condition đọc vars', async () => {
    const run = load(
      wf(
        [
          { id: 'a', type: 'setVariable', config: { name: 'n', value: '5' } },
          {
            id: 'b',
            type: 'setVariable',
            config: { name: 'n', mode: 'add', value: '{{values.step}}' },
          },
          {
            id: 'c',
            type: 'condition',
            config: { source: 'vars', field: 'n', operator: 'eq', value: '7' },
          },
          { id: 'd', type: 'showMessage', config: { text: 'n={{vars.n}}' } },
          {
            id: 'e',
            type: 'showMessage',
            config: { kind: 'error', text: 'sai' },
          },
        ],
        [
          ...chain(['a', 'b', 'c']),
          { from: 'c', to: 'd', branch: 'true' },
          { from: 'c', to: 'e', branch: 'false' },
        ],
      ),
      {},
    );
    const c = ctx({ values: { step: 2 } });
    await run.wf(c);
    expect(c.message).toHaveBeenCalledTimes(1);
    expect(c.message).toHaveBeenCalledWith('success', 'n=7');
  });

  it('tên biến sai bị chặn bằng lỗi chứ không chạy mã', async () => {
    const run = load(
      wf([
        {
          id: 'a',
          type: 'setVariable',
          config: { name: 'x"]; evil(); //', value: '1' },
        },
      ]),
      {},
    );
    const c = ctx();
    await run.wf(c);
    expect(c.message).toHaveBeenCalledWith(
      'error',
      expect.stringContaining('không hợp lệ'),
    );
  });
});

describe('workflowCode: Confirm và Delay', () => {
  const nodes: Workflow['nodes'] = [
    { id: 'a', type: 'confirm', config: { text: 'Xóa {{values.name}}?' } },
    { id: 'b', type: 'showMessage', config: { text: 'Đã xóa' } },
    { id: 'c', type: 'showMessage', config: { kind: 'info', text: 'Đã hủy' } },
  ];
  const edges: Workflow['edges'] = [
    { from: 'a', to: 'b', branch: 'true' },
    { from: 'a', to: 'c', branch: 'false' },
  ];

  it('Có đi nhánh true, câu hỏi được nội suy', async () => {
    const run = load([{ id: 'wf', nodes, edges }], {});
    const c = ctx({ values: { name: 'An' } });
    await run.wf(c);
    expect(c.confirm).toHaveBeenCalledWith('Xóa An?');
    expect(c.message).toHaveBeenCalledWith('success', 'Đã xóa');
  });

  it('Không đi nhánh false', async () => {
    const run = load([{ id: 'wf', nodes, edges }], {});
    const c = ctx({ confirm: jest.fn().mockResolvedValue(false) });
    await run.wf(c);
    expect(c.message).toHaveBeenCalledTimes(1);
    expect(c.message).toHaveBeenCalledWith('info', 'Đã hủy');
  });

  it('Delay chờ rồi chạy tiếp; thời gian xấu thành 0', async () => {
    const run = load(
      [
        {
          id: 'wf',
          nodes: [
            { id: 'a', type: 'delay', config: { ms: 20 } },
            { id: 'b', type: 'delay', config: { ms: 'abc' } },
            { id: 'c', type: 'showMessage', config: { text: 'xong' } },
          ],
          edges: [
            { from: 'a', to: 'b' },
            { from: 'b', to: 'c' },
          ],
        },
      ],
      {},
    );
    const c = ctx();
    const started = Date.now();
    await run.wf(c);
    expect(Date.now() - started).toBeGreaterThanOrEqual(15);
    expect(c.message).toHaveBeenCalledWith('success', 'xong');
  });
});

describe('workflowCode: For each', () => {
  const rows = [
    { id: 'a', name: 'A', price: 10 },
    { id: 'b', name: 'B', price: 20 },
  ];
  const products = (): Api => ({
    ...api(),
    list: jest.fn().mockResolvedValue({ data: rows }),
  });

  it('lặp body cho từng phần tử, cộng dồn biến rồi chạy nhánh done', async () => {
    const nodes: Workflow['nodes'] = [
      { id: 'l', type: 'callApi', config: { entity: 'P', op: 'list' } },
      { id: 'f', type: 'forEach', config: { list: 'result' } },
      {
        id: 'm',
        type: 'showMessage',
        config: { text: '{{index}}:{{item.name}}' },
      },
      {
        id: 's',
        type: 'setVariable',
        config: { name: 'total', mode: 'add', value: '{{item.price}}' },
      },
      { id: 'd', type: 'showMessage', config: { text: 'Tổng {{vars.total}}' } },
    ];
    const edges: Workflow['edges'] = [
      { from: 'l', to: 'f' },
      { from: 'f', to: 'm', branch: 'body' },
      { from: 'm', to: 's' },
      { from: 'f', to: 'd', branch: 'done' },
    ];
    const run = load([{ id: 'wf', nodes, edges }], { P: products() });
    const c = ctx();
    await run.wf(c);
    expect((c.message as jest.Mock).mock.calls).toEqual([
      ['success', '0:A'],
      ['success', '1:B'],
      ['success', 'Tổng 30'],
    ]);
  });

  it('xóa từng phần tử bằng idSource item; condition lọc theo item', async () => {
    const p = products();
    const nodes: Workflow['nodes'] = [
      { id: 'l', type: 'callApi', config: { entity: 'P', op: 'list' } },
      { id: 'f', type: 'forEach', config: {} },
      {
        id: 'c',
        type: 'condition',
        config: { source: 'item', field: 'price', operator: 'gt', value: '15' },
      },
      {
        id: 'x',
        type: 'callApi',
        config: { entity: 'P', op: 'delete', idSource: 'item' },
      },
    ];
    const edges: Workflow['edges'] = [
      { from: 'l', to: 'f' },
      { from: 'f', to: 'c', branch: 'body' },
      { from: 'c', to: 'x', branch: 'true' },
    ];
    const run = load([{ id: 'wf', nodes, edges }], { P: p });
    await run.wf(ctx());
    expect(p.remove).toHaveBeenCalledTimes(1);
    expect(p.remove).toHaveBeenCalledWith('b');
  });

  it('item và index không rò ra sau vòng lặp; danh sách không phải mảng thì bỏ qua body', async () => {
    const nodes: Workflow['nodes'] = [
      { id: 'f', type: 'forEach', config: { list: 'values.rows' } },
      { id: 'm', type: 'showMessage', config: { text: 'body {{item}}' } },
      {
        id: 'd',
        type: 'showMessage',
        config: { text: 'xong [{{item}}] [{{index}}]' },
      },
    ];
    const edges: Workflow['edges'] = [
      { from: 'f', to: 'm', branch: 'body' },
      { from: 'f', to: 'd', branch: 'done' },
    ];
    const run = load([{ id: 'wf', nodes, edges }], {});
    const a = ctx({ values: { rows: [1, 2] } });
    await run.wf(a);
    expect((a.message as jest.Mock).mock.calls).toEqual([
      ['success', 'body 1'],
      ['success', 'body 2'],
      ['success', 'xong [] []'],
    ]);
    const b = ctx({ values: { rows: 'không phải mảng' } });
    await run.wf(b);
    expect((b.message as jest.Mock).mock.calls).toEqual([
      ['success', 'xong [] []'],
    ]);
  });

  it('For each lồng nhau và cắt ở 1000 phần tử', async () => {
    const nodes: Workflow['nodes'] = [
      { id: 'f1', type: 'forEach', config: { list: 'values.a' } },
      { id: 'f2', type: 'forEach', config: { list: 'values.b' } },
      { id: 'm', type: 'showMessage', config: { text: '{{item}}' } },
    ];
    const edges: Workflow['edges'] = [
      { from: 'f1', to: 'f2', branch: 'body' },
      { from: 'f2', to: 'm', branch: 'body' },
    ];
    const run = load([{ id: 'wf', nodes, edges }], {});
    const c = ctx({ values: { a: [1, 2], b: ['x', 'y'] } });
    await run.wf(c);
    expect((c.message as jest.Mock).mock.calls.map((call) => call[1])).toEqual([
      'x',
      'y',
      'x',
      'y',
    ]);

    const big = ctx({
      values: { a: Array.from({ length: 1500 }, () => 0), b: [] },
    });
    const counter: Workflow['nodes'] = [
      { id: 'f', type: 'forEach', config: { list: 'values.a' } },
      {
        id: 's',
        type: 'setVariable',
        config: { name: 'n', mode: 'add', value: '1' },
      },
      { id: 'd', type: 'showMessage', config: { text: '{{vars.n}}' } },
    ];
    const run2 = load(
      [
        {
          id: 'wf',
          nodes: counter,
          edges: [
            { from: 'f', to: 's', branch: 'body' },
            { from: 'f', to: 'd', branch: 'done' },
          ],
        },
      ],
      {},
    );
    await run2.wf(big);
    expect(big.message).toHaveBeenCalledWith('success', '1000');
  });

  it('lỗi trong body dừng cả workflow và báo lỗi', async () => {
    const p = products();
    p.create.mockRejectedValue(new Error('Hỏng'));
    const nodes: Workflow['nodes'] = [
      { id: 'f', type: 'forEach', config: { list: 'values.a' } },
      { id: 'x', type: 'callApi', config: { entity: 'P', op: 'create' } },
      { id: 'd', type: 'showMessage', config: { text: 'không tới' } },
    ];
    const run = load(
      [
        {
          id: 'wf',
          nodes,
          edges: [
            { from: 'f', to: 'x', branch: 'body' },
            { from: 'f', to: 'd', branch: 'done' },
          ],
        },
      ],
      { P: p },
    );
    const c = ctx({ values: { a: [1, 2, 3] } });
    await run.wf(c);
    expect(p.create).toHaveBeenCalledTimes(1);
    expect(c.message).toHaveBeenCalledTimes(1);
    expect(c.message).toHaveBeenCalledWith('error', 'Hỏng');
  });
});

describe('workflowCode: chuỗi người dùng với node mới không thoát khỏi literal', () => {
  it('confirm, setVariable, forEach và payload độc hại không sinh mã thực thi', () => {
    const hostile = '"); process.exit(1); //`${x}';
    const code = workflowCode([
      {
        id: 'w',
        nodes: [
          { id: 'a', type: 'confirm', config: { text: hostile } },
          {
            id: 'b',
            type: 'setVariable',
            config: { name: hostile, value: hostile, mode: hostile },
          },
          { id: 'c', type: 'forEach', config: { list: hostile } },
          {
            id: 'd',
            type: 'callApi',
            config: {
              entity: 'E',
              op: 'create',
              payload: [hostile, 5 as unknown as string],
              saveAs: hostile,
            },
          },
          { id: 'e', type: 'delay', config: { ms: hostile } },
        ],
        edges: [
          { from: 'a', to: 'b', branch: 'true' },
          { from: 'b', to: 'c' },
          { from: 'c', to: 'd', branch: 'body' },
          { from: 'd', to: 'e' },
        ],
      },
    ]);
    expect(code).not.toMatch(/^\s*process\.exit/m);
    expect(code).not.toContain('scope.vars["');
    for (const line of code.split('\n'))
      expect(line).not.toMatch(/^\s*"\); process/);
  });
});
