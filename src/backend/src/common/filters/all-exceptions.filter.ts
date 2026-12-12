// [CodeFlow · backend Studio]
// Bắt mọi lỗi của Studio và trả về một dạng JSON thống nhất (mã lỗi, thông báo, danh sách chi tiết
// theo đường dẫn).

import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { Prisma } from '../../generated/prisma/client';
import { AppRequest } from '../types';

export interface ErrorDetail {
  path: string;
  message: string;
  code?: string;
}

export class ApiException extends HttpException {
  constructor(
    status: HttpStatus,
    message: string,
    readonly details?: ErrorDetail[],
  ) {
    super(message, status);
  }
}

const CODE_BY_STATUS: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  422: 'VALIDATION_ERROR',
  429: 'RATE_LIMITED',
  503: 'SERVICE_UNAVAILABLE',
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<AppRequest>();

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        return this.send(res, 409, 'CONFLICT', 'Dữ liệu đã tồn tại');
      }
      if (exception.code === 'P2003' || exception.code === 'P2034') {
        return this.send(
          res,
          409,
          'CONFLICT',
          'Dữ liệu đã thay đổi, hãy thử lại',
        );
      }
      if (exception.code === 'P2025') {
        return this.send(res, 404, 'NOT_FOUND', 'Không tìm thấy dữ liệu');
      }
    }

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : (exception as { status?: number })?.status;
    if (status && status >= 400 && status < 500) {
      const details =
        exception instanceof ApiException ? exception.details : undefined;
      // Nest bọc lỗi cú pháp JSON vào HTTP 400 cùng đoạn body gây lỗi.
      const useExceptionMessage =
        exception instanceof HttpException &&
        (status !== 400 || exception instanceof ApiException);
      const message = useExceptionMessage
        ? this.messageOf(exception)
        : this.parserMessage(status);
      return this.send(
        res,
        status,
        CODE_BY_STATUS[status] ?? 'BAD_REQUEST',
        message,
        details,
      );
    }
    if (status === 503) {
      return this.send(
        res,
        status,
        CODE_BY_STATUS[status],
        'Dịch vụ tạm thời gián đoạn',
      );
    }

    // Thông báo Prisma và parser có thể chứa dữ liệu đầu vào, kể cả mật khẩu.
    const name = exception instanceof Error ? exception.name : 'UnknownError';
    const code =
      exception instanceof Prisma.PrismaClientKnownRequestError
        ? exception.code
        : '';
    this.logger.error(`${req.id} ${name} ${code}`);
    return this.send(res, 500, 'INTERNAL_ERROR', 'Lỗi máy chủ');
  }

  private parserMessage(status: number): string {
    if (status === 413) return 'Dữ liệu gửi lên quá lớn';
    if (status === 415) return 'Định dạng dữ liệu không được hỗ trợ';
    return 'Dữ liệu gửi lên sai cấu trúc';
  }

  private messageOf(exception: HttpException): string {
    const body = exception.getResponse();
    if (typeof body === 'string') return body;
    const message = (body as { message?: string | string[] }).message;
    return Array.isArray(message)
      ? message.join('; ')
      : (message ?? exception.message);
  }

  private send(
    res: Response,
    status: number,
    code: string,
    message: string,
    details?: ErrorDetail[],
  ) {
    res.status(status).json({
      error: { code, message, details: details ?? [] },
    });
  }
}
