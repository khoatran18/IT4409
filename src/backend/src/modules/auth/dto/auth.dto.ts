// [CodeFlow · backend Studio]
// Kiểu dữ liệu vào và luật kiểm tra cho đăng ký, đăng nhập, làm mới token của Studio.

import { Matches } from 'class-validator';
import {
  BcryptPassword,
  NormalizedEmail,
} from '../../../common/validation/fields';

class CredentialsDto {
  @NormalizedEmail()
  email: string;
}

export class RegisterDto extends CredentialsDto {
  @BcryptPassword()
  password: string;
}

export class LoginDto extends CredentialsDto {
  // Cho phép đăng nhập với mật khẩu toàn dấu cách đã tạo trước đây.
  @BcryptPassword(false)
  password: string;
}

export class RefreshTokenDto {
  @Matches(/^[A-Za-z0-9_-]{64}$/, { message: 'Refresh token không hợp lệ' })
  refreshToken: string;
}
