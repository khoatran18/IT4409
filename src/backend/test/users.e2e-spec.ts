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
const email = (name: string) => `${name}-${runId}@users.e2e.test`;

describe('Quản lý tài khoản Studio (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: Redis;
  const tokens: Record<string, string> = {};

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
    await prisma.user.update({
      where: { id: res.body.data.user.id },
      data: { role },
    });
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
    await makeUser('staff', 'staff');
    await makeUser('user', 'user');
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { endsWith: `-${runId}@users.e2e.test` } },
    });
    await redis.quit();
    await app.close();
  });

  it('tự đăng ký luôn là role user', async () => {
    await resetRateLimits();
    const res = await http()
      .post(`${API}/auth/register`)
      .send({ email: email('self'), password })
      .expect(201);
    expect(res.body.data.user.role).toBe('user');
  });

  it.each(['admin', 'staff', 'user'] as Role[])(
    'admin tạo được tài khoản role %s và tài khoản đăng nhập được',
    async (role) => {
      const res = await http()
        .post(`${API}/users`)
        .set(as('admin'))
        .send({ email: email(`new-${role}`), password, role })
        .expect(201);
      expect(res.body.data).toMatchObject({ email: email(`new-${role}`), role });
      expect(res.body.data).not.toHaveProperty('passwordHash');

      await resetRateLimits();
      const login = await http()
        .post(`${API}/auth/login`)
        .send({ email: email(`new-${role}`), password })
        .expect(200);
      expect(login.body.data.user.role).toBe(role);
    },
  );

  it('email trùng thì 409, role hoặc mật khẩu sai thì 422', async () => {
    await http()
      .post(`${API}/users`)
      .set(as('admin'))
      .send({ email: email('new-user'), password, role: 'user' })
      .expect(409);
    await http()
      .post(`${API}/users`)
      .set(as('admin'))
      .send({ email: email('bad-role'), password, role: 'root' })
      .expect(422);
    await http()
      .post(`${API}/users`)
      .set(as('admin'))
      .send({ email: email('short'), password: '123', role: 'user' })
      .expect(422);
  });

  it('staff và user không tạo hay xem được danh sách tài khoản', async () => {
    for (const name of ['staff', 'user']) {
      await http()
        .post(`${API}/users`)
        .set(as(name))
        .send({ email: email(`x-${name}`), password, role: 'user' })
        .expect(403);
      await http().get(`${API}/users`).set(as(name)).expect(403);
    }
    await http().get(`${API}/users`).expect(401);
  });

  it('admin xem danh sách, không lộ passwordHash', async () => {
    const res = await http().get(`${API}/users`).set(as('admin')).expect(200);
    const mine = res.body.data.find(
      (u: { email: string }) => u.email === email('new-admin'),
    );
    expect(mine).toMatchObject({ role: 'admin' });
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
  });

  it('admin đổi role tài khoản khác, role mới có hiệu lực khi đăng nhập lại', async () => {
    const list = await http().get(`${API}/users`).set(as('admin')).expect(200);
    const target = list.body.data.find(
      (u: { email: string }) => u.email === email('user'),
    );
    const res = await http()
      .patch(`${API}/users/${target.id}`)
      .set(as('admin'))
      .send({ role: 'staff' })
      .expect(200);
    expect(res.body.data).toMatchObject({ id: target.id, role: 'staff' });
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');

    await resetRateLimits();
    const login = await http()
      .post(`${API}/auth/login`)
      .send({ email: email('user'), password })
      .expect(200);
    expect(login.body.data.user.role).toBe('staff');
  });

  it('đổi role bị chặn: chính mình 403, role sai 422, không tồn tại 404, không phải admin 403', async () => {
    const list = await http().get(`${API}/users`).set(as('admin')).expect(200);
    const find = (name: string) =>
      list.body.data.find((u: { email: string }) => u.email === email(name));
    await http()
      .patch(`${API}/users/${find('admin').id}`)
      .set(as('admin'))
      .send({ role: 'user' })
      .expect(403);
    await http()
      .patch(`${API}/users/${find('staff').id}`)
      .set(as('admin'))
      .send({ role: 'root' })
      .expect(422);
    await http()
      .patch(`${API}/users/00000000-0000-0000-0000-000000000000`)
      .set(as('admin'))
      .send({ role: 'user' })
      .expect(404);
    await http()
      .patch(`${API}/users/${find('staff').id}`)
      .set(as('staff'))
      .send({ role: 'admin' })
      .expect(403);
    await http()
      .patch(`${API}/users/${find('staff').id}`)
      .send({ role: 'admin' })
      .expect(401);
  });
});
