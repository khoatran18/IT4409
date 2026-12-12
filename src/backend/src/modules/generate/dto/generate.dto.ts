// [CodeFlow · backend Studio]
// Kiểu dữ liệu vào khi Generate: email và mật khẩu admin của app sinh ra (chỉ đi vào zip).

import { ValidateBy } from 'class-validator';
import { z } from 'zod';
import {
  BcryptPassword,
  NormalizedEmail,
} from '../../../common/validation/fields';
import { UNSAFE_DOTENV_CHARS } from '../../../generator/helpers/field';

function SafeEnvValue(): PropertyDecorator {
  // Dùng cùng quy tắc với bộ sinh .env để lỗi hiện ngay tại ô nhập.
  return ValidateBy({
    name: 'safeEnvValue',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'string' && !UNSAFE_DOTENV_CHARS.test(value),
      defaultMessage: () =>
        "Không được chứa dấu ', dấu \\ hoặc ký tự điều khiển",
    },
  });
}

// Seed trong app sinh ra cũng đọc email bằng z.email().
const generatedEmail = z.email();

export class GenerateDto {
  @NormalizedEmail()
  @SafeEnvValue()
  @ValidateBy({
    name: 'generatedEmail',
    validator: {
      validate: (value: unknown) => generatedEmail.safeParse(value).success,
      defaultMessage: () => 'Email admin không đúng định dạng',
    },
  })
  adminEmail: string;

  @BcryptPassword()
  @SafeEnvValue()
  adminPassword: string;
}
