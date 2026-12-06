import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Redis } from 'ioredis';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { ConfigService } from '../src/config/config.service';
import type { Role } from '../src/common/types';
import { PrismaService } from '../src/prisma/prisma.service';

const API = '/api/v1';
const password = 'password123';
const runId = Date.now();
const email = (name: string) => `${name}-${runId}@ws.e2e.test`;

describe('Workspace và grants (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: Redis;
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};

  const http = () => request(app.getHttpServer());
  const as = (name: string) => ({ Authorization: `Bearer ${tokens[name]}` });

  async function resetRateLimits() {
    const keys = await redis.keys('rate:*');
    if (keys.length) await redis.del(keys);
  }

  async function makeUser(name: string, role: Role) {
    await resetRateLimits();
    const res = await http()
      .post(`${API}/auth/register`)
      .send({ email: email(name), password })
      .expect(201);
    ids[name] = res.body.data.user.id;
    await prisma.user.update({ where: { id: ids[name] }, data: { role } });
    const login = await http()
      .post(`${API}/auth/login`)
      .send({ email: email(name), password })
      .expect(200);
    tokens[name] = login.body.data.accessToken;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    redis = new Redis(app.get(ConfigService).env.REDIS_URL);

    await makeUser('admin', 'admin');
    await makeUser('owner', 'staff'); // chủ project
    await makeUser('staff', 'staff');
    await makeUser('staff2', 'staff');
    await makeUser('viewer', 'user');
    await makeUser('viewer2', 'user');
    await makeUser('outsider', 'user');
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: { email: { endsWith: `-${runId}@ws.e2e.test` } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);
    await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.workspace.deleteMany({
      where: { createdBy: { in: userIds } },
    });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await redis.quit();
    await app.close();
  });

  describe('workspaces', () => {
    it('chỉ admin tạo được workspace', async () => {
      await http()
        .post(`${API}/workspaces`)
        .set(as('owner'))
        .send({ name: 'Nhóm A' })
        .expect(403);
      const res = await http()
        .post(`${API}/workspaces`)
        .set(as('admin'))
        .send({ name: 'Nhóm A' })
        .expect(201);
      ids.workspace = res.body.data.id;
    });

    it('thêm thành viên bằng email, trùng thì 409, role vượt role tài khoản thì 403', async () => {
      const added = await http()
        .post(`${API}/workspaces/${ids.workspace}/members`)
        .set(as('admin'))
        .send({ email: email('owner') })
        .expect(201);
      expect(added.body.data).toMatchObject({
        userId: ids.owner,
        role: 'staff',
        email: email('owner'),
      });
      await http()
        .post(`${API}/workspaces/${ids.workspace}/members`)
        .set(as('admin'))
        .send({ userId: ids.owner })
        .expect(409);
      await http()
        .post(`${API}/workspaces/${ids.workspace}/members`)
        .set(as('admin'))
        .send({ userId: ids.viewer, role: 'staff' })
        .expect(403);
      await http()
        .post(`${API}/workspaces/${ids.workspace}/members`)
        .set(as('admin'))
        .send({ email: 'khong-ton-tai@ws.e2e.test' })
        .expect(404);
      await http()
        .post(`${API}/workspaces/${ids.workspace}/members`)
        .set(as('owner'))
        .send({ userId: ids.viewer })
        .expect(403);
    });

    it('chỉ thành viên (hoặc admin) xem được danh sách; người ngoài thấy 404', async () => {
      const list = await http()
        .get(`${API}/workspaces/${ids.workspace}/members`)
        .set(as('owner'))
        .expect(200);
      expect(list.body.data.map((m: { email: string }) => m.email)).toEqual(
        expect.arrayContaining([email('admin'), email('owner')]),
      );
      await http()
        .get(`${API}/workspaces/${ids.workspace}/members`)
        .set(as('outsider'))
        .expect(404);
    });

    it('GET /workspaces: thành viên chỉ thấy workspace của mình', async () => {
      const mine = await http()
        .get(`${API}/workspaces`)
        .set(as('owner'))
        .expect(200);
      expect(mine.body.data.map((w: { id: string }) => w.id)).toContain(
        ids.workspace,
      );
      const others = await http()
        .get(`${API}/workspaces`)
        .set(as('outsider'))
        .expect(200);
      expect(others.body.data).toEqual([]);
    });

    it('tạo project trong workspace: phải là thành viên; lọc theo workspaceId', async () => {
      await http()
        .post(`${API}/projects`)
        .set(as('staff'))
        .send({ name: 'P', workspaceId: ids.workspace })
        .expect(403);
      const ok = await http()
        .post(`${API}/projects`)
        .set(as('owner'))
        .send({ name: 'Shop', workspaceId: ids.workspace })
        .expect(201);
      ids.project = ok.body.data.id;
      expect(ok.body.data.workspaceId).toBe(ids.workspace);
      expect(ok.body.data.access).toBe('edit');

      await http()
        .post(`${API}/projects`)
        .set(as('owner'))
        .send({ name: 'Riêng' })
        .expect(201);
      const filtered = await http()
        .get(`${API}/projects?workspaceId=${ids.workspace}`)
        .set(as('owner'))
        .expect(200);
      expect(filtered.body.data).toHaveLength(1);
      expect(filtered.body.data[0].id).toBe(ids.project);
    });

    it('gỡ thành viên', async () => {
      await http()
        .post(`${API}/workspaces/${ids.workspace}/members`)
        .set(as('admin'))
        .send({ userId: ids.staff })
        .expect(201);
      await http()
        .delete(`${API}/workspaces/${ids.workspace}/members/${ids.staff}`)
        .set(as('admin'))
        .expect(204);
      await http()
        .delete(`${API}/workspaces/${ids.workspace}/members/${ids.staff}`)
        .set(as('admin'))
        .expect(404);
    });
  });

  describe('grants', () => {
    const grant = (who: string, body: object, projectId = ids.project) =>
      http()
        .post(`${API}/projects/${projectId}/grants`)
        .set(as(who))
        .send(body);

    it('chủ project (staff) cấp view cho user; admin cấp edit cho staff', async () => {
      await grant('owner', { userId: ids.viewer, level: 'view' }).expect(201);
      await grant('admin', { email: email('staff'), level: 'edit' }).expect(
        201,
      );
    });

    it('người được cấp thấy project trong danh sách với access tương ứng', async () => {
      const viewerList = await http()
        .get(`${API}/projects`)
        .set(as('viewer'))
        .expect(200);
      expect(viewerList.body.data).toHaveLength(1);
      expect(viewerList.body.data[0].access).toBe('view');

      const staffList = await http()
        .get(`${API}/projects`)
        .set(as('staff'))
        .expect(200);
      expect(staffList.body.data[0].access).toBe('edit');

      const outsider = await http()
        .get(`${API}/projects`)
        .set(as('outsider'))
        .expect(200);
      expect(outsider.body.data).toEqual([]);
    });

    it('view: xem, validate được nhưng không sửa, không generate, không xem grants', async () => {
      const got = await http()
        .get(`${API}/projects/${ids.project}`)
        .set(as('viewer'))
        .expect(200);
      expect(got.body.data.access).toBe('view');
      await http()
        .post(`${API}/projects/${ids.project}/validate`)
        .set(as('viewer'))
        .expect(200);
      await http()
        .put(`${API}/projects/${ids.project}`)
        .set(as('viewer'))
        .send({ schema: got.body.data.schema, version: got.body.data.version })
        .expect(403);
      await http()
        .post(`${API}/projects/${ids.project}/generate`)
        .set(as('viewer'))
        .send({ adminEmail: 'a@b.co', adminPassword: 'Mat-khau-1' })
        .expect(403);
      await http()
        .get(`${API}/projects/${ids.project}/grants`)
        .set(as('viewer'))
        .expect(403);
    });

    it('edit: staff được cấp sửa được project', async () => {
      const got = await http()
        .get(`${API}/projects/${ids.project}`)
        .set(as('staff'))
        .expect(200);
      await http()
        .put(`${API}/projects/${ids.project}`)
        .set(as('staff'))
        .send({ schema: got.body.data.schema, version: got.body.data.version })
        .expect(200);
      const list = await http()
        .get(`${API}/projects/${ids.project}/grants`)
        .set(as('staff'))
        .expect(200);
      expect(list.body.data).toHaveLength(2);
    });

    it('canGrant: user không cấp cho ai', async () => {
      const res = await grant('viewer', { userId: ids.viewer2, level: 'view' });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('canGrant: người không có quyền trên project thấy 404', async () => {
      await grant('outsider', { userId: ids.viewer2, level: 'view' }).expect(
        404,
      );
    });

    it('canGrant: owner là staff nên cũng không cấp được cho staff khác', async () => {
      await grant('owner', { userId: ids.staff2, level: 'view' }).expect(403);
    });

    it('canGrant: staff không cấp cho staff khác hay admin (role không thấp hơn)', async () => {
      await grant('staff', { userId: ids.staff2, level: 'view' }).expect(403);
      await grant('staff', { userId: ids.admin, level: 'view' }).expect(403);
    });

    it('canGrant: không cấp edit cho user, không cấp cho chủ project', async () => {
      await grant('owner', { userId: ids.viewer2, level: 'edit' }).expect(403);
      await grant('admin', { userId: ids.owner, level: 'view' }).expect(403);
    });

    it('canGrant: staff chỉ có view không cấp được edit (không tự nâng quyền)', async () => {
      await grant('admin', { userId: ids.staff2, level: 'view' }).expect(201);
      // staff2 không sửa được project nhưng thấy được
      await http()
        .get(`${API}/projects/${ids.project}`)
        .set(as('staff2'))
        .expect(200);
      const res = await grant('staff2', { userId: ids.viewer2, level: 'edit' });
      expect(res.status).toBe(403);
    });

    it('staff có edit cấp view cho user (delegation hợp lệ)', async () => {
      await grant('staff', { userId: ids.viewer2, level: 'view' }).expect(201);
      await http()
        .get(`${API}/projects/${ids.project}`)
        .set(as('viewer2'))
        .expect(200);
    });

    it('cấp lại cập nhật mức quyền thay vì tạo trùng', async () => {
      await grant('admin', { userId: ids.staff2, level: 'edit' }).expect(201);
      const list = await http()
        .get(`${API}/projects/${ids.project}/grants`)
        .set(as('owner'))
        .expect(200);
      const entries = list.body.data.filter(
        (g: { userId: string }) => g.userId === ids.staff2,
      );
      expect(entries).toHaveLength(1);
      expect(entries[0].level).toBe('edit');
    });

    it('body sai trả 422', async () => {
      await grant('owner', { userId: ids.viewer, level: 'owner' }).expect(422);
      await grant('owner', { level: 'view' }).expect(422);
    });

    it('thu hồi: chịu cùng quy tắc, người bị thu hồi mất quyền', async () => {
      // viewer không thu hồi được grant của người khác
      await http()
        .delete(`${API}/projects/${ids.project}/grants/${ids.viewer2}`)
        .set(as('viewer'))
        .expect(403);
      // staff không thu hồi được grant của staff khác
      await http()
        .delete(`${API}/projects/${ids.project}/grants/${ids.staff2}`)
        .set(as('staff'))
        .expect(403);
      await http()
        .delete(`${API}/projects/${ids.project}/grants/${ids.viewer2}`)
        .set(as('staff'))
        .expect(204);
      await http()
        .get(`${API}/projects/${ids.project}`)
        .set(as('viewer2'))
        .expect(404);
      await http()
        .delete(`${API}/projects/${ids.project}/grants/${ids.viewer2}`)
        .set(as('owner'))
        .expect(404);
    });

    it('audit log ghi mọi lần cấp, cấp lại và thu hồi', async () => {
      const res = await http()
        .get(`${API}/projects/${ids.project}/audit`)
        .set(as('owner'))
        .expect(200);
      const actions = (res.body.data as { action: string }[]).map(
        (a) => a.action,
      );
      expect(actions.filter((a) => a === 'grant.create').length).toBe(4);
      expect(actions).toContain('grant.update');
      expect(actions).toContain('grant.revoke');
      const revoke = res.body.data.find(
        (a: { action: string }) => a.action === 'grant.revoke',
      );
      expect(revoke).toMatchObject({
        actorId: ids.staff,
        targetUserId: ids.viewer2,
        projectId: ids.project,
      });
      await http()
        .get(`${API}/projects/${ids.project}/audit`)
        .set(as('viewer'))
        .expect(403);
    });

    it('lần cấp bị từ chối không để lại log', async () => {
      const before = await prisma.auditLog.count({
        where: { projectId: ids.project },
      });
      await grant('viewer', { userId: ids.viewer2, level: 'view' }).expect(403);
      expect(
        await prisma.auditLog.count({ where: { projectId: ids.project } }),
      ).toBe(before);
    });

    it('xóa project giữ audit log, xóa grants theo cascade', async () => {
      await http()
        .delete(`${API}/projects/${ids.project}`)
        .set(as('admin'))
        .expect(204);
      expect(
        await prisma.projectGrant.count({ where: { projectId: ids.project } }),
      ).toBe(0);
      expect(
        await prisma.auditLog.count({ where: { projectId: ids.project } }),
      ).toBeGreaterThan(0);
    });
  });
});
