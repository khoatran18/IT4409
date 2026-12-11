import type { ProjectSchema, Workflow } from '@codeflow/schema';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { serverWorkflowCode, workflowCode } from './workflow';

const runtimeSource = readFileSync(
  join(__dirname, '../../templates/frontend/src/workflows/runtime.ts.raw'),
  'utf8',
).replace(/^export /gm, '');

type Mock = jest.Mock;
interface FakeModel {
  findMany: Mock;
  findUnique: Mock;
  create: Mock;
  update: Mock;
  delete: Mock;
}
const fakeModel = (): FakeModel => ({
  findMany: jest.fn().mockResolvedValue([]),
  findUnique: jest.fn().mockResolvedValue(null),
  create: jest.fn().mockImplementation(async ({ data }) => ({ id: 'new', ...data })),
  update: jest.fn().mockImplementation(async ({ where, data }) => ({ id: where.id, ...data })),
  delete: jest.fn().mockResolvedValue(undefined),
});

const schemaOf = (
  workflows: Workflow[],
  hooks: Record<string, Record<string, string>> = { Product: { afterCreate: workflows[0]?.id ?? 'wf' } },
): ProjectSchema =>
  ({
    meta: { name: 'demo', version: 1, database: 'postgres' },
    entities: [
      {
        name: 'Product',
        ownerOnly: false,
        hooks: hooks.Product,
        fields: [
          { name: 'name', type: 'string' },
          { name: 'quantity', type: 'number' },
        ],
      },
      {
        name: 'StockLog',
        ownerOnly: true,
        hooks: hooks.StockLog,
        fields: [
          { name: 'note', type: 'string' },
          { name: 'delta', type: 'number' },
          { name: 'done', type: 'boolean' },
        ],
      },
    ],
    roles: ['admin', 'user'],
    auth: { allowSelfRegister: false },
    permissions: {},
    pages: [],
    workflows,
  }) as unknown as ProjectSchema;

interface HookContext {
  values: Record<string, unknown>;
  params: Record<string, unknown>;
  actorId: string;
}
type HookFn = (ctx: HookContext) => Promise<void>;

/** Ghép runtime + khai báo kiểu + code server sinh ra, biên dịch rồi chạy với Prisma và schema Zod giả. */
function load(schema: ProjectSchema, models: Record<string, FakeModel>) {
  const code = serverWorkflowCode({ data: { root: { schema } } } as never);
  const source = `
    ${runtimeSource}
    declare const prisma: any;
    declare const productInputSchema: any;
    declare const stockLogInputSchema: any;
    interface Delegate { findMany(a: unknown): Promise<unknown[]>; findUnique(a: unknown): Promise<unknown>; create(a: unknown): Promise<unknown>; update(a: unknown): Promise<unknown>; delete(a: unknown): Promise<unknown> }
    interface Schema { parse(d: unknown): Record<string, unknown>; partial(): { parse(d: unknown): Record<string, unknown> } }
    interface HookContext { values: Record<string, unknown>; params: Record<string, unknown>; actorId: string }
    type HookEvent = 'afterCreate' | 'afterUpdate' | 'afterDelete';
    ${code}
    return hooks;`;
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  // schema Zod giả: parse trả nguyên dữ liệu, ném lỗi nếu có field "bad"
  const zod = {
    parse: (d: Record<string, unknown>) => {
      if ('bad' in d) throw new Error('Dữ liệu không hợp lệ');
      return d;
    },
    partial: () => ({ parse: (d: Record<string, unknown>) => d }),
  };
  const prisma = { product: models.Product, stockLog: models.StockLog };
  return new Function('prisma', 'productInputSchema', 'stockLogInputSchema', js)(prisma, zod, zod) as Record<
    string,
    Record<string, HookFn>
  >;
}

const ctx = (values: Record<string, unknown>, over: Partial<HookContext> = {}): HookContext => ({
  values,
  params: { event: 'afterCreate', entity: 'Product', id: values.id },
  actorId: 'user-1',
  ...over,
});

const wf = (nodes: Workflow['nodes'], edges: Workflow['edges'] = [], id = 'wf'): Workflow => ({ id, nodes, edges });

describe('serverWorkflowCode: hook phía server', () => {
  it('afterCreate tạo bản ghi ở entity khác, nội suy values và ép kiểu theo field', async () => {
    const log = fakeModel();
    const hooks = load(
      schemaOf([
        wf([
          {
            id: 'a',
            type: 'callApi',
            config: { entity: 'StockLog', op: 'create', payload: ['note=Tạo {{values.name}}', 'delta={{values.quantity}}', 'done=true'] },
          },
        ]),
      ]),
      { Product: fakeModel(), StockLog: log },
    );
    await hooks.Product.afterCreate(ctx({ id: 'p1', name: 'Bút', quantity: '7' }));
    // StockLog là ownerOnly nên chủ sở hữu là người thao tác
    expect(log.create).toHaveBeenCalledWith({ data: { note: 'Tạo Bút', delta: 7, done: true, ownerId: 'user-1' } });
  });

  it('entity không ownerOnly không bị gán ownerId', async () => {
    const product = fakeModel();
    const hooks = load(
      schemaOf([wf([{ id: 'a', type: 'callApi', config: { entity: 'Product', op: 'create', payload: ['name=Con'] } }])]),
      { Product: product, StockLog: fakeModel() },
    );
    await hooks.Product.afterCreate(ctx({ id: 'p1' }));
    expect(product.create).toHaveBeenCalledWith({ data: { name: 'Con' } });
  });

  it('condition rẽ nhánh theo bản ghi', async () => {
    const log = fakeModel();
    const hooks = load(
      schemaOf([
        wf(
          [
            { id: 'c', type: 'condition', config: { field: 'quantity', operator: 'lt', value: '5' } },
            { id: 'a', type: 'callApi', config: { entity: 'StockLog', op: 'create', payload: ['note=Sắp hết {{values.name}}'] } },
          ],
          [{ from: 'c', to: 'a', branch: 'true' }],
        ),
      ]),
      { Product: fakeModel(), StockLog: log },
    );
    await hooks.Product.afterCreate(ctx({ name: 'A', quantity: 2 }));
    await hooks.Product.afterCreate(ctx({ name: 'B', quantity: 50 }));
    expect(log.create).toHaveBeenCalledTimes(1);
    expect(log.create.mock.calls[0][0].data.note).toBe('Sắp hết A');
  });

  it('list + forEach + update theo item, biến cộng dồn', async () => {
    const product = fakeModel();
    product.findMany.mockResolvedValue([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    const hooks = load(
      schemaOf([
        wf(
          [
            { id: 'l', type: 'callApi', config: { entity: 'Product', op: 'list' } },
            { id: 'f', type: 'forEach', config: {} },
            { id: 's', type: 'setVariable', config: { name: 'n', mode: 'add', value: '1' } },
            { id: 'u', type: 'callApi', config: { entity: 'Product', op: 'update', idSource: 'item', payload: ['name={{item.name}} #{{vars.n}}'] } },
          ],
          [
            { from: 'l', to: 'f' },
            { from: 'f', to: 's', branch: 'body' },
            { from: 's', to: 'u' },
          ],
        ),
      ]),
      { Product: product, StockLog: fakeModel() },
    );
    await hooks.Product.afterCreate(ctx({ id: 'x' }));
    expect(product.findMany).toHaveBeenCalledWith({ take: 1000 });
    expect(product.update).toHaveBeenNthCalledWith(1, { where: { id: 'a' }, data: { name: 'A #1' } });
    expect(product.update).toHaveBeenNthCalledWith(2, { where: { id: 'b' }, data: { name: 'B #2' } });
  });

  it('get và delete theo values.id; get không thấy thì ném lỗi, thiếu id thì ném lỗi', async () => {
    const product = fakeModel();
    product.findUnique.mockResolvedValueOnce({ id: 'p1', name: 'A' }).mockResolvedValue(null);
    const hooks = load(
      schemaOf([
        wf(
          [
            { id: 'g', type: 'callApi', config: { entity: 'Product', op: 'get', saveAs: 'found' } },
            { id: 'd', type: 'callApi', config: { entity: 'Product', op: 'delete' } },
          ],
          [{ from: 'g', to: 'd' }],
        ),
      ]),
      { Product: product, StockLog: fakeModel() },
    );
    await hooks.Product.afterCreate(ctx({ id: 'p1' }));
    expect(product.findUnique).toHaveBeenCalledWith({ where: { id: 'p1' } });
    expect(product.delete).toHaveBeenCalledWith({ where: { id: 'p1' } });
    await expect(hooks.Product.afterCreate(ctx({ id: 'p2' }))).rejects.toThrow('Không tìm thấy bản ghi');
    await expect(hooks.Product.afterCreate(ctx({}))).rejects.toThrow('Thiếu id');
  });

  it('dữ liệu không qua được schema Zod thì hook ném lỗi và không ghi', async () => {
    const log = fakeModel();
    const hooks = load(
      schemaOf([wf([{ id: 'a', type: 'callApi', config: { entity: 'StockLog', op: 'create', payload: ['bad=1'] } }])]),
      { Product: fakeModel(), StockLog: log },
    );
    await expect(hooks.Product.afterCreate(ctx({ id: 'p' }))).rejects.toThrow('Dữ liệu không hợp lệ');
    expect(log.create).not.toHaveBeenCalled();
  });

  it('bộ chặn bước: vòng lặp lồng nhau quá lớn bị dừng thay vì chạy vô hạn', async () => {
    const product = fakeModel();
    product.findMany.mockResolvedValue(Array.from({ length: 1000 }, (_, i) => ({ id: String(i) })));
    const hooks = load(
      schemaOf([
        wf(
          [
            { id: 'l', type: 'callApi', config: { entity: 'Product', op: 'list' } },
            { id: 'f1', type: 'forEach', config: {} },
            { id: 'f2', type: 'forEach', config: { list: 'result' } },
            { id: 's', type: 'setVariable', config: { name: 'n', mode: 'add', value: '1' } },
          ],
          [
            { from: 'l', to: 'f1' },
            { from: 'f1', to: 'f2', branch: 'body' },
            { from: 'f2', to: 's', branch: 'body' },
          ],
        ),
      ]),
      { Product: product, StockLog: fakeModel() },
    );
    await expect(hooks.Product.afterCreate(ctx({ id: 'x' }))).rejects.toThrow('quá nhiều bước');
  });

  it('node chỉ có nghĩa ở trình duyệt bị bỏ qua, node sau nó vẫn chạy', async () => {
    const log = fakeModel();
    const hooks = load(
      schemaOf([
        wf(
          [
            { id: 'm', type: 'showMessage', config: { text: 'x' } },
            { id: 'n', type: 'navigate', config: { to: '/x' } },
            { id: 'a', type: 'callApi', config: { entity: 'StockLog', op: 'create', payload: ['note=ok'] } },
          ],
          [{ from: 'm', to: 'n' }, { from: 'n', to: 'a' }],
        ),
      ]),
      { Product: fakeModel(), StockLog: log },
    );
    await hooks.Product.afterCreate(ctx({ id: 'p' }));
    expect(log.create).toHaveBeenCalledTimes(1);
  });

  it('chỉ sinh hook cho entity/sự kiện đã khai báo; params có event, entity, id', async () => {
    const product = fakeModel();
    const hooks = load(
      schemaOf(
        [
          wf([{ id: 'a', type: 'callApi', config: { entity: 'Product', op: 'create', payload: ['name={{params.event}}:{{params.entity}}:{{params.id}}'] } }], [], 'created'),
          wf([{ id: 'a', type: 'callApi', config: { entity: 'Product', op: 'create', payload: ['name=bị xóa {{values.name}}'] } }], [], 'removed'),
        ],
        { Product: { afterCreate: 'created', afterDelete: 'removed' } },
      ),
      { Product: product, StockLog: fakeModel() },
    );
    expect(Object.keys(hooks)).toEqual(['Product']);
    expect(Object.keys(hooks.Product).sort()).toEqual(['afterCreate', 'afterDelete']);
    await hooks.Product.afterCreate(ctx({ id: 'p9' }, { params: { event: 'afterCreate', entity: 'Product', id: 'p9' } }));
    expect(product.create).toHaveBeenCalledWith({ data: { name: 'afterCreate:Product:p9' } });
  });

  it('chuỗi người dùng nhập không thoát khỏi literal', async () => {
    const hostile = '"); process.exit(1); //`${x}';
    const log = fakeModel();
    const hooks = load(
      schemaOf([wf([{ id: '*/ evil', type: 'callApi', config: { entity: 'StockLog', op: 'create', payload: [`note=${hostile}`], saveAs: hostile } }])]),
      { Product: fakeModel(), StockLog: log },
    );
    await hooks.Product.afterCreate(ctx({ id: 'p' }));
    expect(log.create.mock.calls[0][0].data.note).toBe(hostile);
  });

  it('không có hook thì không sinh gì đáng kể; workflow hook không vào bundle trình duyệt', () => {
    const schema = schemaOf([
      wf([{ id: 'a', type: 'callApi', config: { entity: 'StockLog', op: 'create' } }], [], 'server-only'),
      wf([{ id: 'n', type: 'navigate', config: { to: '/x' } }], [], 'ui'),
    ], { Product: { afterCreate: 'server-only' } });
    const client = workflowCode(schema.workflows, { data: { root: { schema } } } as never);
    expect(client).toContain('"ui"');
    expect(client).not.toContain('server-only');
    expect(client).not.toContain('model(');
    expect(serverWorkflowCode({ data: { root: { schema: schemaOf([], {}) } } } as never)).toContain('const hooks');
  });
});
