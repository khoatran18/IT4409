import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { roleRank } from '../../common/policies/project-access';
import type { AuthUser, Role } from '../../common/types';
import { PrismaService } from '../../prisma/prisma.service';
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
    return this.prisma.workspace.create({
      data: {
        name,
        createdBy: user.id,
        members: { create: { userId: user.id, role: user.role } },
      },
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

  async addMember(workspaceId: string, dto: AddMemberDto) {
    await this.assertExists(workspaceId);
    const target = await this.prisma.user.findFirst({
      where: dto.userId ? { id: dto.userId } : { email: dto.email },
    });
    if (!target) throw new NotFoundException('Không tìm thấy người dùng');

    // role trong workspace không được cao hơn role tài khoản
    const role: Role = dto.role ?? target.role;
    if (roleRank(role) > roleRank(target.role)) {
      throw new ForbiddenException(
        'Role trong workspace không được cao hơn role tài khoản',
      );
    }
    const exists = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: target.id } },
    });
    if (exists) throw new ConflictException('Người dùng đã ở trong workspace');

    const member = await this.prisma.workspaceMember.create({
      data: { workspaceId, userId: target.id, role },
      select: MEMBER_SELECT,
    });
    const { user: u, ...rest } = member;
    return { ...rest, email: u.email };
  }

  async removeMember(workspaceId: string, userId: string) {
    const result = await this.prisma.workspaceMember.deleteMany({
      where: { workspaceId, userId },
    });
    if (result.count === 0)
      throw new NotFoundException('Không có thành viên này');
  }

  private async assertExists(workspaceId: string) {
    const found = await this.prisma.workspace.count({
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
