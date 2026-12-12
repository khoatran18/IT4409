import { Body, Controller, Get, Post } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { CreateUserDto } from './dto/user.dto';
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
}
