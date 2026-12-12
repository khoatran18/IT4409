import {
  type ArgumentsHost,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { AllExceptionsFilter } from './all-exceptions.filter';

describe('Phản hồi lỗi API', () => {
  function run(error: unknown) {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
        getRequest: () => ({ id: 'request-test' }),
      }),
    } as unknown as ArgumentsHost;
    new AllExceptionsFilter().catch(error, host);
    return { status, json };
  }

  it('đổi lỗi Prisma dự kiến thành 404 hoặc 409 mà không trả chi tiết nội bộ', () => {
    for (const [code, statusCode, apiCode] of [
      ['P2002', 409, 'CONFLICT'],
      ['P2003', 409, 'CONFLICT'],
      ['P2034', 409, 'CONFLICT'],
      ['P2025', 404, 'NOT_FOUND'],
    ] as const) {
      const error = new Prisma.PrismaClientKnownRequestError(
        'SQL chứa dữ liệu test',
        {
          code,
          clientVersion: 'test',
        },
      );
      const { status, json } = run(error);
      expect(status).toHaveBeenCalledWith(statusCode);
      expect(json).toHaveBeenCalledWith({
        error: { code: apiCode, message: expect.any(String), details: [] },
      });
      expect(JSON.stringify(json.mock.calls)).not.toContain(error.message);
    }
  });

  it('trả lỗi parser gọn và log lỗi 500 bằng mã yêu cầu, không log payload', () => {
    const malformed = run(
      new BadRequestException('JSON sai gần nội dung nhạy cảm'),
    );
    expect(malformed.status).toHaveBeenCalledWith(400);
    expect(malformed.json).toHaveBeenCalledWith({
      error: {
        code: 'BAD_REQUEST',
        message: 'Dữ liệu gửi lên sai cấu trúc',
        details: [],
      },
    });
    const { status, json } = run({ status: 413, message: 'Nội dung nhạy cảm' });
    expect(status).toHaveBeenCalledWith(413);
    expect(json).toHaveBeenCalledWith({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Dữ liệu gửi lên quá lớn',
        details: [],
      },
    });

    const logger = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    try {
      const unknown = run(new Error('Nội dung nhạy cảm'));
      expect(unknown.status).toHaveBeenCalledWith(500);
      expect(unknown.json).toHaveBeenCalledWith({
        error: { code: 'INTERNAL_ERROR', message: 'Lỗi máy chủ', details: [] },
      });
      expect(logger).toHaveBeenCalledWith(
        expect.stringContaining('request-test'),
      );
      expect(JSON.stringify(logger.mock.calls)).not.toContain(
        'Nội dung nhạy cảm',
      );
    } finally {
      logger.mockRestore();
    }
  });
});
