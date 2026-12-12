// [CodeFlow · backend Studio]
// Cấu hình dùng chung cho app Studio (và test e2e): CORS, kiểm tra JSON, ValidationPipe, định dạng
// lỗi. Một nơi duy nhất để bật các lớp bảo vệ.

import {
  HttpStatus,
  INestApplication,
  ValidationError,
  ValidationPipe,
} from '@nestjs/common';
import type { ExpressAdapter } from '@nestjs/platform-express';
import type { Express, NextFunction, Response } from 'express';
import {
  requireJson,
  validateJson,
} from './common/middleware/json-request.middleware';
import { RequestLoggerMiddleware } from './common/middleware/request-logger.middleware';
import type { AppRequest } from './common/types';
import { parseTrustProxy } from './config/env';
import { ConfigService } from './config/config.service';
import { SCHEMA_BUDGET } from './schema-validator/db-limits';
import {
  ApiException,
  ErrorDetail,
} from './common/filters/all-exceptions.filter';

function flatten(errors: ValidationError[], prefix = ''): ErrorDetail[] {
  return errors.flatMap((error) => {
    const property = error.property ?? 'body';
    const path = prefix ? `${prefix}.${property}` : property;
    const own = Object.values(error.constraints ?? {}).map((message) => ({
      path,
      message:
        error.constraints?.whitelistValidation === message
          ? 'Trường này không được phép'
          : message,
    }));
    return [...own, ...flatten(error.children ?? [], path)];
  });
}

export function setupApp(app: INestApplication) {
  app.setGlobalPrefix('api/v1');
  const { env } = app.get(ConfigService);
  const adapter = app.getHttpAdapter() as ExpressAdapter;
  const express = adapter.getInstance<Express>();

  // Rate limit chỉ dùng IP do proxy đã cấu hình chuyển tiếp.
  express.set('trust proxy', parseTrustProxy(env.TRUST_PROXY));
  express.disable('x-powered-by');

  // Gắn mã yêu cầu trước khi đọc body để lỗi parser cũng có mã tra cứu.
  const requestLogger = new RequestLoggerMiddleware();
  app.use((req: AppRequest, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    requestLogger.use(req, res, next);
  });
  app.enableCors({
    origin: env.CORS_ORIGIN,
    exposedHeaders: ['Content-Disposition', 'X-Request-Id', 'Retry-After'],
  });
  app.use(requireJson);
  // Chừa chỗ cho version và vỏ JSON khi schema đã dùng hết dung lượng.
  adapter.useBodyParser('json', false, {
    limit: SCHEMA_BUDGET.bytes + 1024,
    strict: false,
  });
  app.use(validateJson);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      validationError: { target: false, value: false },
      transform: true,
      exceptionFactory: (errors) =>
        new ApiException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'Dữ liệu không hợp lệ',
          flatten(errors),
        ),
    }),
  );
}
