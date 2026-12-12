import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createEmptyProject, schoolAdminSample } from '@codeflow/schema';
import { unzipSync } from 'fflate';
import { Redis } from 'ioredis';
import request, { type Response } from 'supertest';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { ConfigService } from '../src/config/config.service';
import { PrismaService } from '../src/prisma/prisma.service';

const API = '/api/v1';
const password = 'password123';
const runId = Date.now();
const email = (name: string) => `${name}-${runId}@e2e.test`;

describe('Studio API (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: Redis;

  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    redis = new Redis(app.get(ConfigService).env.REDIS_URL);
  });

  async function resetRateLimits() {
    const keys = await redis.keys('rate:*');
    if (keys.length) await redis.del(keys);
  }

  beforeEach(resetRateLimits);

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { endsWith: `-${runId}@e2e.test` } },
    });
    await redis.quit();
    await app.close();
  });

  async function register(name: string) {
    const res = await http()
      .post(`${API}/auth/register`)
      .send({ email: email(name), password })
      .expect(201);
    return res.body.data as {
      accessToken: string;
      refreshToken: string;
      user: { id: string; role: string };
    };
  }

  async function loginAs(name: string) {
    const res = await http()
      .post(`${API}/auth/login`)
      .send({ email: email(name), password })
      .expect(200);
    return res.body.data.accessToken as string;
  }

  describe('auth', () => {
    it('đăng ký, đăng nhập, me, refresh, logout', async () => {
      const registered = await register('auth');
      expect(registered.user.role).toBe('user');

      const login = await http()
        .post(`${API}/auth/login`)
        .send({ email: email('auth'), password })
        .expect(200);
      expect(login.headers['x-request-id']).toBeDefined();
      const { accessToken, refreshToken } = login.body.data;

      const me = await http()
        .get(`${API}/auth/me`)
        .set(bearer(accessToken))
        .expect(200);
      expect(me.body.data.email).toBe(email('auth'));

      const refreshed = await http()
        .post(`${API}/auth/refresh`)
        .send({ refreshToken })
        .expect(200);
      expect(refreshed.body.data.refreshToken).not.toBe(refreshToken);
      await http()
        .post(`${API}/auth/refresh`)
        .send({ refreshToken })
        .expect(401);

      await http()
        .post(`${API}/auth/logout`)
        .set(bearer(accessToken))
        .send({ refreshToken: refreshed.body.data.refreshToken })
        .expect(204);
      await http()
        .post(`${API}/auth/refresh`)
        .send({ refreshToken: refreshed.body.data.refreshToken })
        .expect(401);
    });

    it('trả lỗi theo bảng mã', async () => {
      await register('dup');
      const dup = await http()
        .post(`${API}/auth/register`)
        .send({ email: email('dup'), password })
        .expect(409);
      expect(dup.body.error.code).toBe('CONFLICT');

      const invalid = await http()
        .post(`${API}/auth/register`)
        .send({ email: 'x', password: '1' })
        .expect(422);
      expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
      expect(invalid.body.error.details[0]).toHaveProperty('path');

      const wrong = await http()
        .post(`${API}/auth/login`)
        .send({ email: email('dup'), password: 'sai-mat-khau' })
        .expect(401);
      expect(wrong.body.error.code).toBe('UNAUTHENTICATED');

      const noToken = await http().get(`${API}/auth/me`).expect(401);
      expect(noToken.body.error.code).toBe('UNAUTHENTICATED');

      const badJson = await http()
        .post(`${API}/auth/login`)
        .set('Content-Type', 'application/json')
        .send('{bad')
        .expect(400);
      expect(badJson.body.error.code).toBe('BAD_REQUEST');
    });

    it('giới hạn đăng nhập theo IP trả 429 kèm Retry-After', async () => {
      const limit = app.get(ConfigService).env.LOGIN_RATE_LIMIT_PER_MIN;
      for (let i = 0; i < limit; i++) {
        await http()
          .post(`${API}/auth/login`)
          .send({ email: email('rl'), password })
          .expect(401);
      }
      const blocked = await http()
        .post(`${API}/auth/login`)
        .send({ email: email('rl'), password })
        .expect(429);
      expect(blocked.body.error.code).toBe('RATE_LIMITED');
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    });
  });

  describe('projects', () => {
    let staffToken: string;
    let otherToken: string;
    let projectId: string;

    beforeAll(async () => {
      await resetRateLimits();
      const staff = await register('staff');
      await prisma.user.update({
        where: { id: staff.user.id },
        data: { role: 'staff' },
      });
      staffToken = await loginAs('staff');
      otherToken = (await register('other')).accessToken;
    });

    it('role user không tạo được project', async () => {
      const res = await http()
        .post(`${API}/projects`)
        .set(bearer(otherToken))
        .send({ name: 'x' })
        .expect(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('staff tạo project với schema rỗng và version 1', async () => {
      const res = await http()
        .post(`${API}/projects`)
        .set(bearer(staffToken))
        .send({ name: 'Shop' })
        .expect(201);
      projectId = res.body.data.id;
      expect(res.body.data.version).toBe(1);
      expect(res.body.data.schema).toEqual(createEmptyProject('Shop'));
    });

    it('danh sách có meta, người khác không thấy project này', async () => {
      const mine = await http()
        .get(`${API}/projects`)
        .set(bearer(staffToken))
        .expect(200);
      expect(mine.body.meta).toEqual({ page: 1, pageSize: 10, total: 1 });
      expect(mine.body.data[0]).not.toHaveProperty('schema');

      const theirs = await http()
        .get(`${API}/projects`)
        .set(bearer(otherToken))
        .expect(200);
      expect(theirs.body.data).toEqual([]);
      await http()
        .get(`${API}/projects/${projectId}`)
        .set(bearer(otherToken))
        .expect(404);
    });

    it('PUT đúng version tăng version, sai version trả 409', async () => {
      const ok = await http()
        .put(`${API}/projects/${projectId}`)
        .set(bearer(staffToken))
        .send({ schema: schoolAdminSample, version: 1 })
        .expect(200);
      expect(ok.body.data.version).toBe(2);
      expect(ok.body.data.name).toBe('school-admin');

      const stale = await http()
        .put(`${API}/projects/${projectId}`)
        .set(bearer(staffToken))
        .send({ schema: schoolAdminSample, version: 1 })
        .expect(409);
      expect(stale.body.error.code).toBe('CONFLICT');
    });

    it('schema sai trả 422 kèm đường dẫn', async () => {
      const res = await http()
        .put(`${API}/projects/${projectId}`)
        .set(bearer(staffToken))
        .send({
          schema: {
            ...schoolAdminSample,
            entities: [{ name: '1bad', fields: [] }],
          },
          version: 2,
        })
        .expect(422);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details[0].path).toBe('schema.entities.0.name');
    });

    it('validate: schema hợp lệ trả valid=true', async () => {
      const res = await http()
        .post(`${API}/projects/${projectId}/validate`)
        .set(bearer(staffToken))
        .expect(200);
      // Mẫu school-admin cố ý đặt trang /students trùng trang tự sinh của Student, nên có đúng một cảnh báo route
      expect(res.body.data).toMatchObject({ valid: true, errors: [] });
      expect(res.body.data.warnings.map((w: { path: string }) => w.path)).toEqual(['pages[0].route']);
    });

    it('validate: lỗi nghiệp vụ kèm path và code theo contract', async () => {
      const broken = structuredClone(schoolAdminSample);
      broken.pages[0].components[0].props = { columns: ['name'] };
      const current = await http()
        .get(`${API}/projects/${projectId}`)
        .set(bearer(staffToken))
        .expect(200);
      await http()
        .put(`${API}/projects/${projectId}`)
        .set(bearer(staffToken))
        .send({ schema: broken, version: current.body.data.version })
        .expect(200);

      const res = await http()
        .post(`${API}/projects/${projectId}/validate`)
        .set(bearer(staffToken))
        .expect(200);
      expect(res.body.data.valid).toBe(false);
      expect(res.body.data.errors).toEqual([
        {
          path: 'pages[0].components[0].props.entity',
          code: 'REQUIRED',
          message: expect.any(String),
        },
      ]);
    });

    it('validate: người ngoài không thấy project (404)', async () => {
      await http()
        .post(`${API}/projects/${projectId}/validate`)
        .set(bearer(otherToken))
        .expect(404);
    });

    describe('generate', () => {
      const admin = {
        adminEmail: 'owner@shop.test',
        adminPassword: 'Mat-khau-1',
      };
      const binary = (
        res: Response,
        done: (err: Error | null, body: Buffer) => void,
      ) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      };
      const generate = (token: string, body: object) =>
        http()
          .post(`${API}/projects/${projectId}/generate`)
          .set(bearer(token))
          .buffer(true)
          .parse(binary)
          .send(body);

      it('schema không hợp lệ trả 422 với details như /validate', async () => {
        const res = await http()
          .post(`${API}/projects/${projectId}/generate`)
          .set(bearer(staffToken))
          .send(admin)
          .expect(422);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(res.body.error.details).toEqual([
          {
            path: 'pages[0].components[0].props.entity',
            code: 'REQUIRED',
            message: expect.any(String),
          },
        ]);
      });

      it('thân request sai trả 422: mật khẩu ngắn, email sai, ký tự cấm', async () => {
        for (const body of [
          { ...admin, adminPassword: '1234567' },
          { ...admin, adminEmail: 'khong-phai-email' },
          { ...admin, adminPassword: "co'dau-nhay-don" },
          {},
        ]) {
          const res = await http()
            .post(`${API}/projects/${projectId}/generate`)
            .set(bearer(staffToken))
            .send(body)
            .expect(422);
          expect(res.body.error.details.length).toBeGreaterThan(0);
        }
      });

      it('schema hợp lệ trả zip, secret khác nhau mỗi lần, không lộ cho người khác', async () => {
        const current = await http()
          .get(`${API}/projects/${projectId}`)
          .set(bearer(staffToken))
          .expect(200);
        await http()
          .put(`${API}/projects/${projectId}`)
          .set(bearer(staffToken))
          .send({
            schema: schoolAdminSample,
            version: current.body.data.version,
          })
          .expect(200);

        const first = await generate(staffToken, admin).expect(200);
        expect(first.headers['content-type']).toBe('application/zip');
        expect(first.headers['content-disposition']).toBe(
          'attachment; filename="school-admin.zip"',
        );
        const files = unzipSync(new Uint8Array(first.body as Buffer));
        expect(Object.keys(files)).toEqual(
          expect.arrayContaining([
            'school-admin/start.sh',
            'school-admin/docker-compose.yml',
            'school-admin/backend/prisma/schema.prisma',
          ]),
        );
        const env = (zip: typeof files) =>
          Buffer.from(zip['school-admin/.env.example']).toString('utf8');
        expect(env(files)).toContain("ADMIN_EMAIL='owner@shop.test'");
        expect(env(files)).toContain("ADMIN_PASSWORD='Mat-khau-1'");

        const second = await generate(staffToken, admin).expect(200);
        const again = unzipSync(new Uint8Array(second.body as Buffer));
        const secret = (zip: typeof files) =>
          /^JWT_SECRET=(.+)$/m.exec(env(zip))?.[1];
        expect(secret(again)).not.toBe(secret(files));

        const after = await http()
          .get(`${API}/projects/${projectId}`)
          .set(bearer(staffToken))
          .expect(200);
        expect(JSON.stringify(after.body)).not.toContain('Mat-khau-1');
      });

      it('GET /code liệt kê file sẽ sinh, không chứa secret thật; người ngoài 404', async () => {
        const res = await http()
          .get(`${API}/projects/${projectId}/code`)
          .set(bearer(staffToken))
          .expect(200);
        const files = res.body.data as { path: string; content: string }[];
        expect(files.map((f) => f.path)).toEqual(
          expect.arrayContaining([
            'docker-compose.yml',
            'backend/prisma/schema.prisma',
            'frontend/src/App.tsx',
          ]),
        );
        const env = files.find((f) => f.path === '.env.example')!.content;
        expect(env).toContain('admin@example.com');
        expect(env).not.toContain('owner@shop.test');
        await http()
          .get(`${API}/projects/${projectId}/code`)
          .set(bearer(otherToken))
          .expect(404);
      });

      it('người không có quyền sửa không sinh được (403/404)', async () => {
        const res = await generate(otherToken, admin);
        expect([403, 404]).toContain(res.status);
      });

      it('giới hạn riêng cho generate trả 429', async () => {
        const limit = app.get(ConfigService).env.GENERATE_RATE_LIMIT_PER_MIN;
        await resetRateLimits();
        for (let i = 0; i < limit; i++)
          await generate(staffToken, { adminEmail: 'x' }).expect(422);
        const blocked = await generate(staffToken, { adminEmail: 'x' });
        expect(blocked.status).toBe(429);
      });
    });

    it('chỉ admin xóa được project', async () => {
      await http()
        .delete(`${API}/projects/${projectId}`)
        .set(bearer(staffToken))
        .expect(403);
      const admin = await register('admin');
      await prisma.user.update({
        where: { id: admin.user.id },
        data: { role: 'admin' },
      });
      const adminToken = await loginAs('admin');
      await http()
        .get(`${API}/projects/${projectId}`)
        .set(bearer(adminToken))
        .expect(200);
      await http()
        .delete(`${API}/projects/${projectId}`)
        .set(bearer(adminToken))
        .expect(204);
      await http()
        .get(`${API}/projects/${projectId}`)
        .set(bearer(adminToken))
        .expect(404);
    });
  });
});
