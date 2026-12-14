import { createEmptyProject } from '@codeflow/schema';
import { ApiException } from '../../common/filters/all-exceptions.filter';
import type { AuthUser } from '../../common/types';
import type { PrismaService } from '../../prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import { ProjectsService } from './projects.service';

describe('ProjectsService lưu schema', () => {
  const user: AuthUser = { id: 'staff-id', role: 'staff' };
  const id = 'project-id';
  const create = jest.fn();
  const updateMany = jest.fn();
  const findUnique = jest.fn();
  const queryRaw = jest.fn();
  const db = {
    project: { create, updateMany, findUnique },
    $queryRaw: queryRaw,
    // Giao diện giao dịch tương tác: chạy hàm với chính đối tượng này như một transaction client
    $transaction: (fn: (tx: unknown) => unknown) => fn(db),
  };
  const record = jest.fn();
  const projects = new ProjectsService(
    db as unknown as PrismaService,
    {
      record,
    } as unknown as AuditService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    findUnique.mockResolvedValue({ id, ownerId: user.id, grants: [] });
    updateMany.mockResolvedValue({ count: 1 });
    queryRaw.mockResolvedValue([{ id }]);
    create.mockResolvedValue({ id, ownerId: user.id });
  });

  function project(level: unknown) {
    return {
      ...createEmptyProject('Kho hàng'),
      pages: [
        {
          id: 'p1',
          route: '/',
          title: 'Kho hàng 😀',
          components: [{ id: 'c1', type: 'Heading', props: { level } }],
        },
      ],
    };
  }

  it('tạo project thì ghi audit project.create cùng transaction', async () => {
    await projects.create(user, 'Kho hàng');
    expect(record).toHaveBeenCalledWith(
      { action: 'project.create', actorId: user.id, projectId: id },
      db,
    );
  });

  it('không ghi khi cấp tiêu đề sai và ghi đúng kiểu số khi sửa', async () => {
    const bad = project('êf');
    await expect(projects.save(user, id, bad, 1)).rejects.toMatchObject({
      status: 422,
      details: [
        {
          path: 'schema.pages.0.components.0.props.level',
          message: 'Nhập số nguyên từ 1 đến 6',
        },
      ],
    });
    expect(updateMany).not.toHaveBeenCalled();
    expect(queryRaw).not.toHaveBeenCalled();

    await expect(projects.save(user, id, project(4), 1)).resolves.toMatchObject(
      { id },
    );
    expect(updateMany).toHaveBeenCalledWith({
      where: { id, version: 1 },
      data: expect.objectContaining({
        name: 'Kho hàng',
        schema: expect.objectContaining({
          pages: [
            expect.objectContaining({
              components: [{ id: 'c1', type: 'Heading', props: { level: 4 } }],
            }),
          ],
        }),
      }),
    });
  });

  it('dữ liệu xấu ngẫu nhiên trả 422 trong thời gian giới hạn', async () => {
    const proto: unknown = JSON.parse('{"__proto__":{"invalid":true}}');
    let deep: unknown = {};
    for (let i = 0; i < 5000; i++) deep = [deep];
    const values = [
      undefined,
      NaN,
      1e300,
      7.5,
      null,
      '-4',
      '4\0',
      '\ud800',
      'sai😀',
      deep,
      proto,
      Array(5000).fill(42),
    ];
    const started = performance.now();
    let seed = 103;
    for (let i = 1; i < 72; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const value =
        values[1 + (i < values.length ? i - 1 : seed % (values.length - 1))];
      let caught: unknown;
      try {
        await projects.save(user, id, project(value), 1);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(ApiException);
      expect((caught as ApiException).getStatus()).toBe(422);
    }
    expect(performance.now() - started).toBeLessThan(2000);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('khóa dòng project rồi kiểm tra quyền sửa; mất quyền thì không ghi', async () => {
    findUnique.mockResolvedValue({
      id,
      ownerId: 'someone-else',
      grants: [{ level: 'view' }],
    });
    await expect(projects.save(user, id, project(2), 1)).rejects.toMatchObject({
      status: 403,
    });
    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(updateMany).not.toHaveBeenCalled();
  });
});
