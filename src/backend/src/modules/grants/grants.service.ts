import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccessLevel,
  canGrant,
  GRANT_DENIAL_MESSAGES,
} from '../../common/policies/project-access';
import type { AuthUser } from '../../common/types';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ProjectsService } from '../projects/projects.service';
import type { CreateGrantDto } from './dto/grant.dto';

@Injectable()
export class GrantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
    private readonly audit: AuditService,
  ) {}

  async list(user: AuthUser, projectId: string) {
    await this.projects.getForEdit(user, projectId);
    const grants = await this.prisma.projectGrant.findMany({
      where: { projectId },
      include: { user: { select: { email: true, role: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return grants.map(({ user: u, ...g }) => ({
      userId: g.userId,
      email: u.email,
      role: u.role,
      level: g.level,
      grantedBy: g.grantedBy,
      createdAt: g.createdAt,
    }));
  }

  async create(user: AuthUser, projectId: string, dto: CreateGrantDto) {
    const { project, access } = await this.requireVisible(user, projectId);
    const target = await this.prisma.user.findFirst({
      where: dto.userId ? { id: dto.userId } : { email: dto.email },
    });
    if (!target) throw new NotFoundException('Không tìm thấy người dùng');

    this.assertCanGrant(user, access, target, dto.level, project);

    const previous = await this.prisma.projectGrant.findUnique({
      where: { projectId_userId: { projectId, userId: target.id } },
    });
    // nâng/hạ quyền của người đã có grant cũng phải qua quy tắc với mức cũ
    if (previous) {
      this.assertCanGrant(user, access, target, previous.level, project);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.projectGrant.upsert({
        where: { projectId_userId: { projectId, userId: target.id } },
        create: {
          projectId,
          userId: target.id,
          level: dto.level,
          grantedBy: user.id,
        },
        update: { level: dto.level, grantedBy: user.id },
      });
      await this.audit.record(
        {
          action: previous ? 'grant.update' : 'grant.create',
          actorId: user.id,
          projectId,
          targetUserId: target.id,
          detail: {
            level: dto.level,
            previousLevel: previous?.level ?? null,
            targetEmail: target.email,
          },
        },
        tx,
      );
    });
    return {
      userId: target.id,
      email: target.email,
      role: target.role,
      level: dto.level,
    };
  }

  async revoke(user: AuthUser, projectId: string, targetUserId: string) {
    const { project, access } = await this.requireVisible(user, projectId);
    const grant = await this.prisma.projectGrant.findUnique({
      where: { projectId_userId: { projectId, userId: targetUserId } },
      include: { user: { select: { id: true, email: true, role: true } } },
    });
    if (!grant) throw new NotFoundException('Không có grant này');

    // thu hồi chịu cùng quy tắc với cấp mức quyền đó
    this.assertCanGrant(user, access, grant.user, grant.level, project);

    await this.prisma.$transaction(async (tx) => {
      await tx.projectGrant.delete({
        where: { projectId_userId: { projectId, userId: targetUserId } },
      });
      await this.audit.record(
        {
          action: 'grant.revoke',
          actorId: user.id,
          projectId,
          targetUserId,
          detail: { level: grant.level, targetEmail: grant.user.email },
        },
        tx,
      );
    });
  }

  async auditLog(user: AuthUser, projectId: string) {
    await this.projects.getForEdit(user, projectId);
    return this.audit.listForProject(projectId);
  }

  private async requireVisible(user: AuthUser, projectId: string) {
    const found = await this.projects.findWithAccess(user, projectId);
    if (!found) throw new NotFoundException('Không tìm thấy project');
    return found;
  }

  private assertCanGrant(
    user: AuthUser,
    access: AccessLevel | null,
    target: { id: string; role: AuthUser['role'] },
    level: AccessLevel,
    project: { ownerId: string },
  ) {
    const denial = canGrant(user, access, target, level, project);
    if (denial) throw new ForbiddenException(GRANT_DENIAL_MESSAGES[denial]);
  }
}
