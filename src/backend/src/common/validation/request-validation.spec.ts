import type { Request, Response } from 'express';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { parse } from 'dotenv';
import { dotenv } from '../../generator/helpers/field';
import { LoginDto, RegisterDto } from '../../modules/auth/dto/auth.dto';
import { GenerateDto } from '../../modules/generate/dto/generate.dto';
import { CreateGrantDto } from '../../modules/grants/dto/grant.dto';
import {
  CreateProjectDto,
  ListProjectsQuery,
} from '../../modules/projects/dto/project.dto';
import { CreateUserDto } from '../../modules/users/dto/user.dto';
import { AddMemberDto } from '../../modules/workspaces/dto/workspace.dto';
import {
  requireJson,
  validateJson,
} from '../middleware/json-request.middleware';

const ID = '6618fabf-496e-4589-bc1b-792dc658a2e2';
const check = (dto: object) =>
  validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
  });

describe('Kiểm tra dữ liệu tại biên API', () => {
  it('đếm byte UTF-8, chuẩn hóa email và chặn mật khẩu chỉ có khoảng trắng', () => {
    for (const Dto of [LoginDto, RegisterDto, CreateUserDto]) {
      const base = {
        email: '  Admin@Example.COM ',
        ...(Dto === CreateUserDto ? { role: 'admin' } : {}),
      };
      const blank = plainToInstance(Dto, { ...base, password: ' '.repeat(8) });
      if (Dto === LoginDto) expect(check(blank)).toEqual([]);
      else expect(check(blank)).not.toHaveLength(0);
      for (const password of ['😀😀', 'ệ'.repeat(24)]) {
        const dto = plainToInstance(Dto, { ...base, password });
        expect(check(dto)).toEqual([]);
        expect(dto.email).toBe('admin@example.com');
      }
      for (const password of ['😀', 'ệ'.repeat(25), '1234\0abcd', 12345678]) {
        expect(
          check(plainToInstance(Dto, { ...base, password })),
        ).not.toHaveLength(0);
      }
    }
  });

  it('chỉ nhận một định danh người dùng, kiểm tra cả định dạng và kiểu', () => {
    for (const [Dto, extra] of [
      [AddMemberDto, {}],
      [CreateGrantDto, { level: 'view' }],
    ] as const) {
      for (const body of [{ userId: ID }, { email: ' A@EXAMPLE.COM ' }]) {
        expect(check(plainToInstance(Dto, { ...body, ...extra }))).toEqual([]);
      }
      for (const body of [
        {},
        { userId: {} },
        { email: ['a@example.com'] },
        { email: 'x' },
        { userId: ID, email: 'a@example.com' },
        { userId: ID, email: null },
      ]) {
        expect(
          check(plainToInstance(Dto, { ...body, ...extra })),
        ).not.toHaveLength(0);
      }
    }
  });

  it('kiểm tra tên project và chỉ chuyển query số nguyên thập phân trong giới hạn', () => {
    expect(
      check(plainToInstance(CreateProjectDto, { name: 'a'.repeat(60) })),
    ).toEqual([]);
    expect(
      check(plainToInstance(CreateProjectDto, { name: 'a'.repeat(61) })),
    ).not.toHaveLength(0);
    expect(check(plainToInstance(ListProjectsQuery, {}))).toEqual([]);
    expect(
      check(
        plainToInstance(ListProjectsQuery, {
          page: '21474837',
          pageSize: '100',
        }),
      ),
    ).toEqual([]);
    for (const page of [
      '21474838',
      '-1',
      '0',
      '0xff',
      '1e2',
      '2x',
      ['1', '2'],
    ]) {
      expect(
        check(plainToInstance(ListProjectsQuery, { page })),
      ).not.toHaveLength(0);
    }
    expect(
      check(plainToInstance(ListProjectsQuery, { pageSize: '101' })),
    ).not.toHaveLength(0);
  });

  it('giữ nguyên mật khẩu an toàn qua dotenv và từ chối giá trị phá định dạng hoặc seed', () => {
    const good = {
      adminEmail: ' ADMIN@example.COM ',
      adminPassword: '  Mat khau #$`"  ',
    };
    const dto = plainToInstance(GenerateDto, good);
    expect(check(dto)).toEqual([]);
    expect(dto.adminEmail).toBe('admin@example.com');
    expect(
      parse(`ADMIN_PASSWORD=${dotenv(dto.adminPassword)}\n`).ADMIN_PASSWORD,
    ).toBe(good.adminPassword);
    for (const adminPassword of [
      "12345678'",
      '12345678\\',
      'abcd\nefgh',
      'ệ'.repeat(25),
    ]) {
      expect(
        check(plainToInstance(GenerateDto, { ...good, adminPassword })),
      ).not.toHaveLength(0);
    }
    for (const adminEmail of [
      "o'hara@example.com",
      'tên@example.com',
      'bad email',
    ]) {
      expect(
        check(plainToInstance(GenerateDto, { ...good, adminEmail })),
      ).not.toHaveLength(0);
    }
  });

  it('chỉ đọc body JSON và chặn cấu trúc nguy hiểm trước khi chuyển DTO', () => {
    const response = {} as Response;
    const next = jest.fn();
    requireJson(
      { headers: {}, is: () => false } as unknown as Request,
      response,
      next,
    );
    expect(next).toHaveBeenLastCalledWith();
    requireJson(
      {
        headers: { 'content-length': '2' },
        is: () => false,
      } as unknown as Request,
      response,
      next,
    );
    expect(next).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 415 }),
    );
    requireJson(
      {
        headers: { 'transfer-encoding': 'chunked' },
        is: () => 'application/json',
      } as unknown as Request,
      response,
      next,
    );
    expect(next).toHaveBeenLastCalledWith();
    validateJson(
      { body: { value: ['Tiếng Việt 😀', 1, null] }, query: {} } as Request,
      response,
      next,
    );
    expect(next).toHaveBeenLastCalledWith();
    for (const body of [
      [],
      1,
      { x: Infinity },
      { x: '\0' },
      { x: '\ud800' },
      { x: { constructor: 1 } },
      JSON.parse('{"__proto__":{}}'),
    ]) {
      expect(() =>
        validateJson({ body, query: {} } as Request, response, next),
      ).toThrow('Dữ liệu không hợp lệ');
    }
  });
});
