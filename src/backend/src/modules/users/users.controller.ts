import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types';
import { Roles } from '../../common/decorators/roles.decorator';
import { CreateUserDto, UpdateRoleDto } from './dto/user.dto';
import { UsersService } from './users.service';

/** Quản lý tài khoản Studio: chỉ admin. Tự đăng ký (`/auth/register`) luôn tạo role `user`. */
@Roles('admin')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list() {
    return this.users.list();
  }

  @Post()
  create(@Body() dto: CreateUserDto) {
    return this.users.createAccount(dto.email, dto.password, dto.role);
  }

  @Patch(':id')
  updateRole(
    @Param('id') id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.users.updateRole(actor.id, id, dto.role);
  }
}
