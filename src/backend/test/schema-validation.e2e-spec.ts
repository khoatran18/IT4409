import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createEmptyProject, type ProjectSchema } from '@codeflow/schema';
import type { Server } from 'node:http';
import type { NextFunction, Response } from 'express';
import request from 'supertest';
import { setupApp } from '../src/app.setup';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import type { AppRequest, AuthUser } from '../src/common/types';
import { ConfigService } from '../src/config/config.service';
import { GenerateController } from '../src/modules/generate/generate.controller';
import { GenerateService } from '../src/modules/generate/generate.service';
import { ProjectsController } from '../src/modules/projects/projects.controller';
import { AuditService } from '../src/modules/audit/audit.service';
import { ProjectsService } from '../src/modules/projects/projects.service';
import { LIMITS } from '../src/schema-validator/db-limits';
import { PrismaService } from '../src/prisma/prisma.service';

const id = '765dd74c-cb39-47da-9316-fc1cb548828b';
const url = `/api/v1/projects/${id}`;
const user: AuthUser = { id, role: 'staff' };

describe('Kiểm tra schema qua HTTP', () => {
  let app: INestApplication;
  let schema: unknown;
  let version: number;
  const create = jest.fn(({ data }: { data: object }) => ({ id, ...data }));
  const update = jest.fn(({ data }: { data: { schema: ProjectSchema } }) => {
    schema = data.schema;
    version++;
    return { count: 1 };
  });

  // DB giả: save() chạy trong giao dịch tương tác có khóa dòng, nên cần $transaction và $queryRaw
  const db = {
    project: {
      create,
      findUnique: () => ({
        id,
        ownerId: user.id,
        schema,
        version,
        grants: [],
      }),
      updateMany: update,
    },
    $queryRaw: () => [{ id }],
    $transaction: <T>(fn: (tx: unknown) => T) => fn(db),
  };

  beforeAll(async () => {
    // Dùng controller, pipe, service và generator thật; thay DB để kiểm tra HTTP độc lập dữ liệu.
    const module = await Test.createTestingModule({
      controllers: [ProjectsController, GenerateController],
      providers: [
        ProjectsService,
        GenerateService,
        { provide: AuditService, useValue: { record: jest.fn() } },
        {
          provide: ConfigService,
          useValue: { env: { TRUST_PROXY: 'false', CORS_ORIGIN: false } },
        },
        {
          provide: PrismaService,
          useValue: db,
        },
      ],
    }).compile();
    app = module.createNestApplication({ bodyParser: false, logger: false });
    app.use((req: AppRequest, _res: Response, next: NextFunction) => {
      req.user = user;
      next();
    });
    setupApp(app);
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();
  });

  beforeEach(() => {
    schema = createEmptyProject('Kiểm tra');
    version = 1;
    update.mockClear();
    create.mockClear();
  });

  afterAll(async () => {
    await app?.close();
  });

  const http = () => request(app.getHttpServer() as Server);
  const save = (schema: unknown) => http().put(url).send({ version, schema });
  const heading = (level: unknown) => ({
    ...createEmptyProject('Kiểm tra'),
    pages: [
      {
        id: 'p1',
        title: 'Xin chào 😀',
        route: '/',
        components: [{ id: 'c1', type: 'Heading', props: { level } }],
      },
    ],
  });
  const generate = () =>
    http().post(`${url}/generate`).send({
      adminEmail: 'admin@example.test',
      adminPassword: 'mat-khau-kiem-thu',
    });

  it('từ chối cấp tiêu đề sai định dạng ngay khi lưu và giữ nguyên bản đã lưu', async () => {
    const res = await save(heading('êf')).expect(422);
    expect(res.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Dự án có thông tin không hợp lệ',
        details: [
          {
            path: 'schema.pages.0.components.0.props.level',
            message: 'Nhập số nguyên từ 1 đến 6',
          },
        ],
      },
    });
    expect(update).not.toHaveBeenCalled();
    await save(heading(4)).expect(200);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('tạo dự án đúng giới hạn và từ chối tên quá dài trước khi ghi', async () => {
    await http()
      .post('/api/v1/projects')
      .send({ name: 'a'.repeat(LIMITS.projectName + 1) })
      .expect(422);
    expect(create).not.toHaveBeenCalled();
    await http()
      .post('/api/v1/projects')
      .send({ name: 'Kho hàng' })
      .expect(201);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('cho lưu Table chưa có cột, từ chối Generate, rồi tạo ZIP khi đủ thông tin', async () => {
    const draft = createEmptyProject('Kiểm tra');
    draft.entities = [{ name: 'Item', ownerOnly: false, fields: [] }];
    draft.pages = [
      {
        id: 'p1',
        title: 'Kho hàng',
        route: '/',
        requireRole: [],
        components: [
          { id: 'c1', type: 'Table', props: { entity: 'Item', columns: [] } },
        ],
      },
    ];
    await save(draft).expect(200);
    const denied = await generate().expect(422);
    expect(denied.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'pages[0].components[0].props.columns',
          code: 'REQUIRED',
        }),
      ]),
    );
    expect(denied.headers['content-disposition']).toBeUndefined();
    draft.pages[0].components[0].props.columns = ['id'];
    await save(draft).expect(200);
    await generate().expect('Content-Type', 'application/zip').expect(200);
  });

  it('dữ liệu lồng sâu, khóa không hợp lệ và ký tự NUL đều trả 422', async () => {
    const poisoned =
      '{"version":1,"schema":{"meta":{"name":"Kiểm tra"},"theme":{"__proto__":{}}}}';
    const nested =
      '{"version":1,"schema":{"meta":{"name":"Kiểm tra"},"x":' +
      '{"x":'.repeat(180) +
      'null' +
      '}'.repeat(180) +
      '}}';
    for (const body of [
      poisoned,
      nested,
      JSON.stringify({ version, schema: heading('x\0y') }),
    ]) {
      const result = await http().put(url).type('json').send(body).expect(422);
      expect(result.body.error.code).toBe('VALIDATION_ERROR');
      expect(result.body.error.details[0]).toHaveProperty('path');
    }
    expect(update).not.toHaveBeenCalled();
  });
});
