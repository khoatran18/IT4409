import { IsIn } from 'class-validator';
import type { Role } from '../../../common/types';
import {
  BcryptPassword,
  NormalizedEmail,
} from '../../../common/validation/fields';

class RoleDto {
  @IsIn(['admin', 'staff', 'user'], {
    message: 'Role phải là admin, staff hoặc user',
  })
  role: Role;
}

export class CreateUserDto extends RoleDto {
  @NormalizedEmail()
  email: string;

  @BcryptPassword()
  password: string;
}

export class UpdateRoleDto extends RoleDto {}
