// [CodeFlow · backend Studio]
// API workspace của Studio: tạo nhóm làm việc, thêm và gỡ thành viên.

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthUser } from '../../common/types';
import { idParam } from '../../common/validation/fields';
import { AddMemberDto, CreateWorkspaceDto } from './dto/workspace.dto';
import { WorkspacesService } from './workspaces.service';

@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.workspaces.list(user);
  }

  @Roles('admin')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateWorkspaceDto) {
    return this.workspaces.create(user, dto.name);
  }

  @Get(':id/members')
  members(@CurrentUser() user: AuthUser, @Param('id', idParam) id: string) {
    return this.workspaces.listMembers(user, id);
  }

  @Roles('admin')
  @Post(':id/members')
  addMember(
    @CurrentUser() user: AuthUser,
    @Param('id', idParam) id: string,
    @Body() dto: AddMemberDto,
  ) {
    return this.workspaces.addMember(user, id, dto);
  }

  @Roles('admin')
  @HttpCode(204)
  @Delete(':id/members/:userId')
  removeMember(
    @CurrentUser() user: AuthUser,
    @Param('id', idParam) id: string,
    @Param('userId', idParam) userId: string,
  ) {
    return this.workspaces.removeMember(user, id, userId);
  }
}
