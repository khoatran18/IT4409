import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import type { Role } from '../../../common/types';

const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** Admin tạo tài khoản cho mọi role, kể cả admin khác */
export class CreateUserDto {
  @Transform(normalizeEmail)
  @IsEmail({}, { message: 'Email không đúng định dạng' })
  email: string;

  @IsString()
  @MinLength(8, { message: 'Mật khẩu cần ít nhất 8 ký tự' })
  @MaxLength(72)
  password: string;

  @IsIn(['admin', 'staff', 'user'], {
    message: 'Role phải là admin, staff hoặc user',
  })
  role: Role;
}

/** Admin đổi role của tài khoản khác */
export class UpdateRoleDto {
  @IsIn(['admin', 'staff', 'user'], {
    message: 'Role phải là admin, staff hoặc user',
  })
  role: Role;
}
