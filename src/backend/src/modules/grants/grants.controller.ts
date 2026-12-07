import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types';
import { CreateGrantDto } from './dto/grant.dto';
import { GrantsService } from './grants.service';

@Controller('projects/:id')
export class GrantsController {
  constructor(private readonly grants: GrantsService) {}

  @Get('grants')
  list(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.grants.list(user, id);
  }

  @Post('grants')
  create(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateGrantDto,
  ) {
    return this.grants.create(user, id, dto);
  }

  @HttpCode(204)
  @Delete('grants/:userId')
  revoke(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.grants.revoke(user, id, userId);
  }

  @Get('audit')
  audit(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.grants.auditLog(user, id);
  }
}
