// [CodeFlow · backend Studio]
// Chặn body không phải JSON, JSON lồng quá sâu, khóa nguyên mẫu (__proto__) và chuỗi lỗi trước khi
// vào controller.

import { HttpStatus } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ApiException } from '../filters/all-exceptions.filter';

// Chặn dữ liệu lồng quá sâu trước khi các bộ chuyển đổi duyệt đệ quy.
const MAX_DEPTH = 128;
const PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const INVALID_TEXT = /[\0\p{Cs}]/u;

export function requireJson(req: Request, _res: Response, next: NextFunction) {
  const hasBody =
    req.headers['transfer-encoding'] !== undefined ||
    Number(req.headers['content-length']) > 0;
  if (hasBody && !req.is('application/json')) {
    return next(
      new ApiException(
        HttpStatus.UNSUPPORTED_MEDIA_TYPE,
        'Chỉ nhận dữ liệu JSON',
      ),
    );
  }
  next();
}

function invalidInput(path: string, message: string): never {
  throw new ApiException(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'Dữ liệu không hợp lệ',
    [{ path, message }],
  );
}

function checkValue(value: unknown, path: string, depth = 0) {
  if (depth > MAX_DEPTH) invalidInput(path, 'Dữ liệu lồng quá sâu');
  if (typeof value === 'string' && INVALID_TEXT.test(value)) {
    invalidInput(path, 'Văn bản chứa ký tự không hợp lệ');
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    invalidInput(path, 'Giá trị phải là số hữu hạn');
  }
  if (value === null || typeof value !== 'object') return;

  for (const [key, item] of Object.entries(value)) {
    if (
      PROTOTYPE_KEYS.has(key) ||
      INVALID_TEXT.test(key) ||
      (depth === 0 && Object.hasOwn(Object.prototype, key))
    ) {
      invalidInput(path, 'Tên trường không hợp lệ');
    }
    checkValue(item, `${path}.${key}`, depth + 1);
  }
}

export function validateJson(req: Request, _res: Response, next: NextFunction) {
  const body: unknown = req.body;
  if (body !== undefined) {
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      invalidInput('body', 'Dữ liệu phải là đối tượng JSON');
    }
    checkValue(body, 'body');
  }
  checkValue(req.query, 'query');
  next();
}
