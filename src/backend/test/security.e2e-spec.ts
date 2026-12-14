import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import type { Role } from '../src/common/types';
import { ConfigService } from '../src/config/config.service';
import { PrismaService } from '../src/prisma/prisma.service';

const API = '/api/v1';
const PASSWORD = 'Mat-khau-cho-test';
const suffix = `-${randomUUID()}@security.e2e.test`;
const email = (name: string) => `${name}${suffix}`;

type Session = { accessToken: string; refreshToken: string };

describe('Bảo mật API Studio (e2e)', () => {
  let app: INestApplication | undefined;
  let prisma: PrismaService | undefined;
  let passwordHash: string;
  let testNumber = 0;
  const ipGroup = randomInt(1, 255);
  const http = () => request(app!.getHttpServer());
  const ip = () => ({ 'X-Forwarded-For': `198.18.${ipGroup}.${testNumber}` });
  const auth = (accessToken: string) => ({
    ...ip(),
    Authorization: `Bearer ${accessToken}`,
  });
  const account = (name: string, role: Role) =>
    prisma!.user.create({ data: { email: email(name), passwordHash, role } });
  const register = (body: object) =>
    http().post(`${API}/auth/register`).set(ip()).send(body);
  const login = (addr: string, password = PASSWORD) =>
    http().post(`${API}/auth/login`).set(ip()).send({ email: addr, password });
  const refresh = (refreshToken: string) =>
    http().post(`${API}/auth/refresh`).set(ip()).send({ refreshToken });
  const signIn = async (addr: string) =>
    (await login(addr).expect(200)).body.data as Session;

  beforeAll(async () => {
    const { env } = new ConfigService();
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      // IP riêng cho từng test để không xóa bộ đếm Redis của bộ test khác.
      .useValue({
        env: { ...env, TRUST_PROXY: '1', LOGIN_RATE_LIMIT_PER_MIN: 30 },
      })
      .compile();
    app = mod.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    passwordHash = await hash(PASSWORD, 10);
  });

  beforeEach(() => {
    testNumber++;
  });

  afterAll(async () => {
    try {
      if (prisma) {
        const users = await prisma.user.findMany({
          where: { email: { endsWith: suffix } },
          select: { id: true },
        });
        const ids = users.map(({ id }) => id);
        await prisma.auditLog.deleteMany({
          where: { targetUserId: { in: ids } },
        });
        await prisma.workspace.deleteMany({
          where: { createdBy: { in: ids } },
        });
        await prisma.user.deleteMany({ where: { id: { in: ids } } });
      }
    } finally {
      await app?.close();
    }
  });

  it('chuẩn hóa email và nhận mật khẩu Unicode ở biên 8 và 72 byte', async () => {
    for (const [name, password] of [
      ['min', '😀😀'],
      ['max', 'ệ'.repeat(24)],
    ]) {
      const addr = email(name);
      const res = await register({
        email: `  ${addr.toUpperCase()}  `,
        password,
      }).expect(201);
      expect(res.body.data.user).toMatchObject({ email: addr, role: 'user' });
      await login(addr.toUpperCase(), password).expect(200);
    }
  });

  it('từ chối body sai kiểu, email sai, mật khẩu sai và trường không được phép', async () => {
    const base = { email: email('bad'), password: PASSWORD };
    for (const body of [
      [{ ...base }],
      { ...base, role: 'admin' },
      { ...base, passwordHash: 'hash' },
      { ...base, id: randomUUID() },
      { ...base, createdAt: '2026-12-12' },
      { ...base, password: { value: PASSWORD } },
      { ...base, password: 12345678 },
      { ...base, password: 'ệ'.repeat(25) },
      { ...base, password: '1234567' },
      { ...base, password: 'abc\0defghi' },
      { ...base, email: 'a\0@example.com' },
      { ...base, email: 'a'.repeat(255) + '@example.com' },
      { ...base, email: 'bad-email' },
    ]) {
      const res = await register(body).expect(422);
      expect(res.body.error).toMatchObject({
        code: 'VALIDATION_ERROR',
        details: expect.any(Array),
      });
    }
    const count = await prisma!.user.count({ where: { email: base.email } });
    expect(count).toBe(0);
  });

  it('chặn khóa prototype, JSON lỗi, body quá lớn và kiểu nội dung khác JSON', async () => {
    const route = () => http().post(`${API}/auth/register`).set(ip());
    for (const body of [
      '{"constructor":{"prototype":{}}}',
      '{"email":{"__proto__":{}}}',
      '42',
      '{"number":1e400}',
      '{"key":' + '['.repeat(130) + 'null' + ']'.repeat(130) + '}',
    ]) {
      await route().type('json').send(body).expect(422);
    }
    const invalid = await route()
      .type('json')
      .send('{"password": "Mat-khau-cho-test",...')
      .expect(400);
    expect(JSON.stringify(invalid.body)).not.toContain(PASSWORD);
    expect(invalid.headers).toMatchObject({
      'x-request-id': expect.any(String),
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'cache-control': 'no-store',
    });
    expect(invalid.headers['x-powered-by']).toBeUndefined();
    await route()
      .type('json')
      .send(JSON.stringify({ value: 'x'.repeat(105_000) }))
      .expect(413);
    await route()
      .type('form')
      .send({ email: email('form'), password: PASSWORD })
      .expect(415);
    const allowedOrigin = app!.get(ConfigService).env.CORS_ORIGIN;
    const cors = await http()
      .options(`${API}/auth/register`)
      .set('Origin', allowedOrigin)
      .set('Access-Control-Request-Method', 'POST')
      .expect(204);
    expect(cors.headers['access-control-allow-origin']).toBe(allowedOrigin);
  });

  it('trả 409 sạch khi tạo email trùng đồng thời và ghi một audit không chứa bí mật', async () => {
    const body = { email: email('duplicate'), password: PASSWORD };
    const responses = await Promise.all([register(body), register(body)]);
    expect(responses.map(({ status }) => status).sort((a, b) => a - b)).toEqual(
      [201, 409],
    );
    const conflict = responses.find(({ status }) => status === 409)!;
    expect(conflict.body).toEqual({
      error: { code: 'CONFLICT', message: 'Dữ liệu đã tồn tại', details: [] },
    });
    const id = responses.find(({ status }) => status === 201)!.body.data.user
      .id as string;
    const logs = await prisma!.auditLog.findMany({
      where: { targetUserId: id },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      action: 'user.create',
      actorId: id,
      detail: { role: 'user' },
    });
  });

  it('đăng nhập sai trả cùng phản hồi với email có và không có tài khoản', async () => {
    const user = await account('login-email', 'user');
    const wrongPassword = 'Mat-khau-khong-dung';
    const exists = await login(user.email, wrongPassword).expect(401);
    const missing = await login(email('login-missing'), wrongPassword).expect(
      401,
    );
    expect(exists.body).toEqual(missing.body);
    expect(exists.body.error).toMatchObject({
      code: 'UNAUTHENTICATED',
      details: [],
    });
    await login(user.email).expect(200);
  });

  it('từ chối JWT hết hạn, sai chữ ký, không ký và claim role đã sửa', async () => {
    const user = await account('jwt', 'user');
    const { accessToken } = await signIn(user.email);
    const jwt = app!.get(JwtService);
    const [header, , signature] = accessToken.split('.');
    const toBase64 = (value: object) =>
      Buffer.from(JSON.stringify(value)).toString('base64url');
    const claims = { sub: user.id, role: 'user' };
    const unsigned = `${toBase64({ alg: 'none' })}.${toBase64(claims)}.`;
    const changedRole = `${header}.${toBase64({ ...claims, role: 'admin' })}.${signature}`;
    const invalidSignature = await jwt.signAsync(claims, {
      secret: 'wrong-signature-for-test',
    });
    const expired = await jwt.signAsync(claims, { expiresIn: -1 });
    for (const token of [unsigned, changedRole, invalidSignature, expired]) {
      await http().get(`${API}/auth/me`).set(auth(token)).expect(401);
    }
    await http().get(`${API}/auth/me`).set(auth(accessToken)).expect(200);
  });

  it('mỗi refresh token chỉ đổi một lần và chỉ chủ phiên được đăng xuất', async () => {
    const user = await account('rotate', 'user');
    const other = await account('other-session', 'user');
    const session = await signIn(user.email);
    const { accessToken: otherToken } = await signIn(other.email);
    const attempts = await Promise.all([
      refresh(session.refreshToken),
      refresh(session.refreshToken),
    ]);
    expect(attempts.map(({ status }) => status).sort((a, b) => a - b)).toEqual([
      200, 401,
    ]);
    const rotated = attempts.find(({ status }) => status === 200)!.body
      .data as Session;
    const logout = (token: string, refreshToken: string) =>
      http().post(`${API}/auth/logout`).set(auth(token)).send({ refreshToken });
    await logout(otherToken, rotated.refreshToken).expect(204);
    const next = (await refresh(rotated.refreshToken).expect(200)).body
      .data as Session;
    await logout(next.accessToken, next.refreshToken).expect(204);
    await refresh(next.refreshToken).expect(401);
  });

  it('admin hạ role lẫn nhau chỉ một lần thành công và thu hồi phiên cũ', async () => {
    const a = await account('admin-a', 'admin');
    const b = await account('admin-b', 'admin');
    const aSession = await signIn(a.email);
    const bSession = await signIn(b.email);
    const patch = (id: string, token: string, role: Role) =>
      http().patch(`${API}/users/${id}`).set(auth(token)).send({ role });

    await patch('khong-phai-id', aSession.accessToken, 'user').expect(422);
    await patch(a.id, aSession.accessToken, 'user').expect(403);
    const attempts = await Promise.all([
      patch(b.id, aSession.accessToken, 'user'),
      patch(a.id, bSession.accessToken, 'user'),
    ]);
    expect(attempts.filter(({ status }) => status === 200)).toHaveLength(1);
    expect(
      attempts.some(({ status }) => status === 403 || status === 401),
    ).toBe(true);
    const loser = attempts[0].status === 200 ? b : a;
    const loserSession = loser.id === b.id ? bSession : aSession;
    const winner = loser.id === b.id ? a : b;
    const winnerSession = winner.id === a.id ? aSession : bSession;
    await http()
      .get(`${API}/users`)
      .set(auth(loserSession.accessToken))
      .expect(401);
    await refresh(loserSession.refreshToken).expect(401);
    await http()
      .get(`${API}/users`)
      .set(auth(winnerSession.accessToken))
      .expect(200);

    const logs = await prisma!.auditLog.findMany({
      where: { targetUserId: loser.id },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      action: 'user.role.update',
      actorId: winner.id,
      detail: { previousRole: 'admin', role: 'user' },
    });
  });

  it('người ngoài không đọc, sửa, cấp quyền hay Generate project hoặc workspace', async () => {
    const admin = await account('scope-admin', 'admin');
    const staff = await account('scope-staff', 'staff');
    const a = auth((await signIn(admin.email)).accessToken);
    const b = auth((await signIn(staff.email)).accessToken);
    const ws = (
      await http()
        .post(`${API}/workspaces`)
        .set(a)
        .send({ name: 'Nhóm A' })
        .expect(201)
    ).body.data.id;
    const project = (
      await http()
        .post(`${API}/projects`)
        .set(a)
        .send({ name: 'Dự án A', workspaceId: ws })
        .expect(201)
    ).body.data;
    const path = `${API}/projects/${project.id}`;
    const credentials = {
      adminEmail: 'admin@example.com',
      adminPassword: PASSWORD,
    };
    await http().get(`${API}/workspaces/${ws}/members`).set(b).expect(404);
    await http()
      .post(`${API}/workspaces/${ws}/members`)
      .set(b)
      .send({ userId: staff.id })
      .expect(403);
    await http()
      .delete(`${API}/workspaces/${ws}/members/${admin.id}`)
      .set(b)
      .expect(403);
    await http()
      .post(`${API}/projects`)
      .set(b)
      .send({ name: 'Nhóm khác', workspaceId: ws })
      .expect(403);
    await http()
      .get(`${API}/projects?workspaceId=${ws}`)
      .set(b)
      .expect(200)
      .expect(({ body }) => expect(body.data).toEqual([]));
    await http().get(path).set(b).expect(404);
    await http()
      .put(path)
      .set(b)
      .send({ schema: project.schema, version: project.version })
      .expect(404);
    await http().delete(path).set(b).expect(403);
    await http()
      .post(`${path}/grants`)
      .set(b)
      .send({ userId: staff.id, level: 'edit' })
      .expect(404);
    await http().post(`${path}/generate`).set(b).send(credentials).expect(404);

    await http()
      .post(`${path}/grants`)
      .set(a)
      .send({ userId: staff.id, level: 'view' })
      .expect(201);
    await http().get(path).set(b).expect(200);
    await http().post(`${path}/generate`).set(b).send(credentials).expect(403);
    await http()
      .put(path)
      .set(b)
      .send({ schema: project.schema, version: project.version })
      .expect(403);
  });

  it('hai lần cấp quyền đồng thời ghi đúng audit và hạ role giảm quyền project, workspace', async () => {
    const admin = await account('grant-admin', 'admin');
    const staff = await account('grant-staff', 'staff');
    const a = auth((await signIn(admin.email)).accessToken);
    const b = auth((await signIn(staff.email)).accessToken);
    const workspace = (
      await http()
        .post(`${API}/workspaces`)
        .set(a)
        .send({ name: 'Nhóm cấp quyền' })
        .expect(201)
    ).body.data;
    const members = `${API}/workspaces/${workspace.id}/members`;
    await http()
      .post(members)
      .set(a)
      .send({ userId: staff.id, role: 'admin' })
      .expect(403);
    await http()
      .post(members)
      .set(a)
      .send({ userId: staff.id, role: 'staff' })
      .expect(201);

    const project = (
      await http()
        .post(`${API}/projects`)
        .set(a)
        .send({ name: 'Cấp quyền đồng thời' })
        .expect(201)
    ).body.data;
    const path = `${API}/projects/${project.id}`;
    const grant = () =>
      http()
        .post(`${path}/grants`)
        .set(a)
        .send({ email: staff.email, level: 'edit' })
        .expect(201);
    await Promise.all([grant(), grant()]);
    const audits = await prisma!.auditLog.findMany({
      where: { projectId: project.id },
      orderBy: { action: 'asc' },
    });
    expect(audits.map(({ action }) => action)).toEqual([
      'grant.create',
      'grant.update',
      'project.create',
    ]);
    const editable = await http().get(path).set(b).expect(200);
    expect(editable.body.data.access).toBe('edit');

    await http()
      .patch(`${API}/users/${staff.id}`)
      .set(a)
      .send({ role: 'user' })
      .expect(200);
    const afterDemotion = auth((await signIn(staff.email)).accessToken);
    const workspaceMembers = await http()
      .get(members)
      .set(afterDemotion)
      .expect(200);
    expect(workspaceMembers.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: staff.id, role: 'user' }),
      ]),
    );

    const visible = await http().get(path).set(afterDemotion).expect(200);
    expect(visible.body.data.access).toBe('view');
    await http()
      .put(path)
      .set(afterDemotion)
      .send({ schema: project.schema, version: project.version })
      .expect(403);
    // Mô phỏng grant còn sót lại từ trước khi có quy tắc hạ quyền.
    await prisma!.projectGrant.update({
      where: { projectId_userId: { projectId: project.id, userId: staff.id } },
      data: { level: 'edit' },
    });
    await http()
      .patch(`${API}/users/${staff.id}`)
      .set(a)
      .send({ role: 'staff' })
      .expect(200);
    const promoted = auth((await signIn(staff.email)).accessToken);
    const afterPromotion = await http().get(path).set(promoted).expect(200);
    expect(afterPromotion.body.data.access).toBe('view');
  });

  it('chặn phân trang sai, hai định danh và thông tin admin Generate sai', async () => {
    const admin = await account('validation-admin', 'admin');
    const a = auth((await signIn(admin.email)).accessToken);
    for (const query of [
      'page=-1',
      'page=9999999999',
      'page=1e2',
      'page=1&page=2',
      'pageSize=101',
      'pageSize=x',
    ]) {
      await http().get(`${API}/projects?${query}`).set(a).expect(422);
    }
    await http().get(`${API}/projects?page=1&pageSize=100`).set(a).expect(200);
    await http()
      .post(`${API}/projects`)
      .set(a)
      .send({ name: 'a'.repeat(61) })
      .expect(422);
    const project = (
      await http()
        .post(`${API}/projects`)
        .set(a)
        .send({ name: 'a'.repeat(60) })
        .expect(201)
    ).body.data;
    const path = `${API}/projects/${project.id}`;
    await http()
      .post(`${path}/grants`)
      .set(a)
      .send({ userId: randomUUID(), email: admin.email, level: 'view' })
      .expect(422);
    for (const [adminEmail, adminPassword] of [
      ['x', PASSWORD],
      ["o'hara@example.com", PASSWORD],
      ['admin@example.com', 'ệ'.repeat(25)],
      ['admin@example.com', 'abc\ndefgh'],
      ['admin@example.com', "password'1"],
    ]) {
      const res = await http()
        .post(`${path}/generate`)
        .set(a)
        .send({ adminEmail, adminPassword })
        .expect(422);
      expect(
        res.body.error.details.some(({ path }: { path: string }) =>
          path.startsWith('admin'),
        ),
      ).toBe(true);
    }
  });
});
