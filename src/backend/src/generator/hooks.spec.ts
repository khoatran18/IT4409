import { inventorySample, schoolAdminSample, type ProjectSchema } from '@codeflow/schema';
import { generate } from './pipeline';

const withHooks = (): ProjectSchema => ({
  meta: { name: 'hooks-demo', version: 1, database: 'postgres' },
  entities: [
    {
      name: 'Product',
      ownerOnly: false,
      hooks: { afterCreate: 'on-create', afterDelete: 'on-delete' },
      fields: [
        { name: 'name', type: 'string', required: true },
        { name: 'quantity', type: 'number', default: 0 },
      ],
    },
    {
      name: 'StockLog',
      ownerOnly: true,
      fields: [{ name: 'note', type: 'string', required: true }],
    },
  ],
  roles: ['admin', 'user'],
  auth: { allowSelfRegister: false },
  permissions: {},
  pages: [],
  workflows: [
    {
      id: 'on-create',
      nodes: [{ id: 'n1', type: 'callApi', config: { entity: 'StockLog', op: 'create', payload: ['note=Tạo {{values.name}}'] } }],
      edges: [],
    },
    {
      id: 'on-delete',
      nodes: [{ id: 'n1', type: 'callApi', config: { entity: 'StockLog', op: 'create', payload: ['note=Xóa {{values.name}}'] } }],
      edges: [],
    },
    {
      id: 'ui',
      nodes: [{ id: 'n1', type: 'showMessage', config: { text: 'xong' } }],
      edges: [],
    },
  ],
});

describe('hook phía server qua pipeline', () => {
  it('sinh workflows/index.ts và runtime.ts cho backend, service gọi runHook đúng sự kiện', async () => {
    const files = await generate(withHooks());
    const read = (path: string) => files.find((f) => f.path === path)?.content ?? '';
    expect(read('backend/src/workflows/index.ts')).toContain('export async function runHook');
    expect(read('backend/src/workflows/index.ts')).toContain('Product: {');
    expect(read('backend/src/workflows/runtime.ts')).toContain('export function createStepGuard');
    // README của app sinh ra liệt kê hook
    expect(read('README.md')).toContain('## Hook phía server');
    expect(read('README.md')).toContain('| Product | `afterCreate` | `on-create` |');

    const product = read('backend/src/modules/product/product.service.ts');
    expect(product).toContain("import { runHook } from '../../workflows'");
    expect(product).toMatch(/runHook\(\s*'Product',\s*'afterCreate'/);
    expect(product).toMatch(/runHook\(\s*'Product',\s*'afterDelete'/);
    expect(product).not.toContain("'afterUpdate'");
    // entity không có hook không import gì thêm
    expect(read('backend/src/modules/stock-log/stock-log.service.ts')).not.toContain('runHook');
  });

  it('hook ở server không lọt vào bundle trình duyệt; workflow giao diện vẫn ở đó', async () => {
    const files = await generate(withHooks());
    const clientWorkflows = files.find((f) => f.path === 'frontend/src/workflows/index.ts')!.content;
    expect(clientWorkflows).toContain("ui: workflow0");
    expect(clientWorkflows).not.toContain('on-create');
    expect(clientWorkflows).not.toContain('on-delete');
  });

  it('app không có hook không sinh file workflows phía backend và không đụng service', async () => {
    const files = await generate(schoolAdminSample);
    const paths = files.map((f) => f.path);
    expect(paths.some((p) => p.startsWith('backend/src/workflows/'))).toBe(false);
    for (const file of files.filter((f) => f.path.endsWith('.service.ts'))) {
      expect(file.content).not.toContain('runHook');
    }
    expect(files.find((f) => f.path === 'README.md')!.content).not.toContain('Hook phía server');
  });

  it('schema mẫu inventory có hook: sinh bảng hook cho Product và service gọi runHook', async () => {
    const files = await generate(inventorySample);
    const hooks = files.find((f) => f.path === 'backend/src/workflows/index.ts')!.content;
    expect(hooks).toMatch(/Product: \{\s*afterCreate: hook0,\s*afterUpdate: hook1,\s*afterDelete: hook2,/);
    const service = files.find((f) => f.path === 'backend/src/modules/product/product.service.ts')!.content;
    expect(service).toContain("from '../../workflows'");
    // workflow giao diện của sample vẫn ở bundle trình duyệt, hook thì không
    const client = files.find((f) => f.path === 'frontend/src/workflows/index.ts')!.content;
    expect(client).toContain('purge-empty');
    expect(client).not.toContain('log-create');
  });

  it('validate chặn hook dùng node chỉ chạy ở trình duyệt', async () => {
    const schema = withHooks();
    schema.workflows[0].nodes.push({ id: 'n2', type: 'navigate', config: { to: '/x' } });
    await expect(generate(schema)).rejects.toThrow('Schema không hợp lệ');
  });
});
