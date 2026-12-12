// [CodeFlow · backend Studio]
// Nghiệp vụ workspace: tạo, thành viên, kiểm tra người gọi có thuộc workspace hay không.

import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { roleRank } from '../../common/policies/project-access';
import type { AuthUser } from '../../common/types';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { lockUsers } from '../users/users.service';
import type { AddMemberDto } from './dto/workspace.dto';

const MEMBER_SELECT = {
  userId: true,
  role: true,
  createdAt: true,
  user: { select: { email: true } },
} as const;

@Injectable()
export class WorkspacesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Admin thấy mọi workspace; người khác chỉ thấy workspace mình là thành viên */
  list(user: AuthUser) {
    return this.prisma.workspace.findMany({
      where:
        user.role === 'admin' ? {} : { members: { some: { userId: user.id } } },
      include: { _count: { select: { members: true, projects: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  create(user: AuthUser, name: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockAdmin(tx, user.id);
      return tx.workspace.create({
        data: {
          name,
          createdBy: user.id,
          members: { create: { userId: user.id, role: 'admin' } },
        },
      });
    });
  }

  async listMembers(user: AuthUser, workspaceId: string) {
    await this.assertMemberOrAdmin(user, workspaceId);
    const members = await this.prisma.workspaceMember.findMany({
      where: { workspaceId },
      select: MEMBER_SELECT,
      orderBy: { createdAt: 'asc' },
    });
    return members.map(({ user: u, ...m }) => ({ ...m, email: u.email }));
  }

  async addMember(actor: AuthUser, workspaceId: string, dto: AddMemberDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.assertExists(workspaceId, tx);
      const target = await tx.user.findUnique({
        where: dto.userId ? { id: dto.userId } : { email: dto.email },
        select: { id: true },
      });
      const targetRole = await this.lockAdmin(tx, actor.id, target?.id);
      if (!target || !targetRole)
        throw new NotFoundException('Không tìm thấy người dùng');

      // Kiểm tra role dưới khóa để không cấp quá quyền khi tài khoản đang bị hạ role.
      const role = dto.role ?? targetRole;
      if (roleRank(role) > roleRank(targetRole)) {
        throw new ForbiddenException(
          'Role trong workspace không được cao hơn role tài khoản',
        );
      }
      const exists = await tx.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: target.id } },
      });
      if (exists)
        throw new ConflictException('Người dùng đã ở trong workspace');

      const member = await tx.workspaceMember.create({
        data: { workspaceId, userId: target.id, role },
        select: MEMBER_SELECT,
      });
      const {
        user: { email },
        ...rest
      } = member;
      return { ...rest, email };
    });
  }

  async removeMember(actor: AuthUser, workspaceId: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockAdmin(tx, actor.id);
      const result = await tx.workspaceMember.deleteMany({
        where: { workspaceId, userId },
      });
      if (result.count === 0)
        throw new NotFoundException('Không có thành viên này');
    });
  }

  private async lockAdmin(
    tx: Prisma.TransactionClient,
    actorId: string,
    targetId?: string,
  ) {
    const locked = await lockUsers(
      tx,
      targetId ? [actorId, targetId] : [actorId],
    );
    if (locked.find((user) => user.id === actorId)?.role !== 'admin') {
      throw new ForbiddenException('Không đủ quyền quản trị');
    }
    return locked.find((user) => user.id === targetId)?.role;
  }

  private async assertExists(
    workspaceId: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const found = await tx.workspace.count({
      where: { id: workspaceId },
    });
    if (!found) throw new NotFoundException('Không tìm thấy workspace');
  }

  private async assertMemberOrAdmin(user: AuthUser, workspaceId: string) {
    await this.assertExists(workspaceId);
    if (user.role === 'admin') return;
    const member = await this.prisma.workspaceMember.count({
      where: { workspaceId, userId: user.id },
    });
    // không lộ workspace tồn tại với người ngoài
    if (!member) throw new NotFoundException('Không tìm thấy workspace');
  }
}
