// [CodeFlow · backend Studio]
// Bộ kiểm tra dùng chung cho DTO của Studio: id, email chuẩn hóa, mật khẩu theo giới hạn bcrypt,
// chuỗi không chứa ký tự lỗi.

import { HttpStatus, ParseUUIDPipe } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsUUID,
  Matches,
  ValidateBy,
  ValidateIf,
} from 'class-validator';
import { ApiException } from '../filters/all-exceptions.filter';

export const MAX_DB_INT = 2_147_483_647;

export const idParam = new ParseUUIDPipe({
  exceptionFactory: () =>
    new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'ID không hợp lệ'),
});

export function NormalizedEmail(): PropertyDecorator {
  return (target, property) => {
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim().toLowerCase() : value,
    )(target, property);
    IsEmail({}, { message: 'Email không đúng định dạng' })(target, property);
    Matches(/^[^"\\\s\p{Cc}]+$/u, { message: 'Email chứa ký tự không hợp lệ' })(
      target,
      property,
    );
    ValidateBy({
      name: 'emailLength',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && Buffer.byteLength(value) <= 254,
        defaultMessage: () => 'Email tối đa 254 byte',
      },
    })(target, property);
  };
}

export function BcryptPassword(rejectBlank = true): PropertyDecorator {
  return ValidateBy({
    name: 'bcryptPassword',
    validator: {
      validate(value: unknown) {
        if (
          typeof value !== 'string' ||
          (rejectBlank && !value.trim()) ||
          /[\0\p{Cs}]/u.test(value)
        )
          return false;
        const bytes = Buffer.byteLength(value);
        return bytes >= 8 && bytes <= 72;
      },
      defaultMessage: () => 'Nhập mật khẩu hợp lệ từ 8 đến 72 byte',
    },
  });
}

type UserLookup = { userId?: string; email?: string };

export class UserLookupDto implements UserLookup {
  @ValidateIf(
    (dto: UserLookup) => dto.userId !== undefined || dto.email === undefined,
  )
  @IsUUID('all', { message: 'ID người dùng không hợp lệ' })
  @ValidateBy({
    name: 'onlyOneUserIdentifier',
    validator: {
      validate: (_value: unknown, args) =>
        (args?.object as UserLookup | undefined)?.email === undefined,
      defaultMessage: () => 'Chỉ nhập ID hoặc email người dùng',
    },
  })
  userId?: string;

  @ValidateIf(
    (dto: UserLookup) => dto.email !== undefined || dto.userId === undefined,
  )
  @NormalizedEmail()
  email?: string;
}
