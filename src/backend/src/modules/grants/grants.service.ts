// [CodeFlow · backend Studio]
// Nghiệp vụ chia sẻ project: chỉ cấp cho role thấp hơn, không tự nâng quyền, ghi nhật ký mỗi lần
// cấp.

import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccessLevel,
  canGrant,
  effectiveAccess,
  GRANT_DENIAL_MESSAGES,
} from '../../common/policies/project-access';
import type { AuthUser } from '../../common/types';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ProjectsService } from '../projects/projects.service';
import { lockUsers } from '../users/users.service';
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
    return this.prisma.$transaction(async (tx) => {
      const project = await this.lockProject(tx, projectId);
      const target = await tx.user.findUnique({
        where: dto.userId ? { id: dto.userId } : { email: dto.email },
        select: { id: true, email: true },
      });
      const { actor, access, targetRole } = await this.requireVisible(
        tx,
        user,
        project,
        target?.id,
      );
      if (!target || !targetRole)
        throw new NotFoundException('Không tìm thấy người dùng');

      const receiver = { ...target, role: targetRole };
      this.assertCanGrant(actor, access, receiver, dto.level, project);

      const previous = await tx.projectGrant.findUnique({
        where: { projectId_userId: { projectId, userId: target.id } },
      });
      // Kiểm tra mức cũ dưới cùng khóa để request khác không kịp thay grant.
      if (previous) {
        const previousAccess = effectiveAccess(
          receiver,
          project,
          previous.level,
        );
        this.assertCanGrant(
          actor,
          access,
          receiver,
          previousAccess ?? previous.level,
          project,
        );
      }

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
      return {
        userId: target.id,
        email: target.email,
        role: targetRole,
        level: dto.level,
      };
    });
  }

  async revoke(user: AuthUser, projectId: string, targetUserId: string) {
    await this.prisma.$transaction(async (tx) => {
      const project = await this.lockProject(tx, projectId);
      const { actor, access, targetRole } = await this.requireVisible(
        tx,
        user,
        project,
        targetUserId,
      );
      const grant = await tx.projectGrant.findUnique({
        where: { projectId_userId: { projectId, userId: targetUserId } },
        include: { user: { select: { id: true, email: true } } },
      });
      if (!grant || !targetRole)
        throw new NotFoundException('Không có grant này');

      const receiver = { ...grant.user, role: targetRole };
      const currentLevel = effectiveAccess(receiver, project, grant.level);
      this.assertCanGrant(
        actor,
        access,
        receiver,
        currentLevel ?? grant.level,
        project,
      );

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

  private async lockProject(tx: Prisma.TransactionClient, id: string) {
    const [project] = await tx.$queryRaw<{ id: string; ownerId: string }[]>`
      SELECT id, owner_id AS "ownerId" FROM projects WHERE id = ${id} FOR UPDATE
    `;
    if (!project) throw new NotFoundException('Không tìm thấy project');
    return project;
  }

  private async requireVisible(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    project: { id: string; ownerId: string },
    targetId?: string,
  ) {
    const locked = await lockUsers(
      tx,
      targetId ? [user.id, targetId] : [user.id],
    );
    const actor = locked.find((account) => account.id === user.id);
    if (!actor || actor.role !== user.role) {
      throw new ForbiddenException(
        'Quyền tài khoản đã thay đổi, hãy đăng nhập lại',
      );
    }

    const grant = await tx.projectGrant.findUnique({
      where: { projectId_userId: { projectId: project.id, userId: actor.id } },
      select: { level: true },
    });
    const access = effectiveAccess(actor, project, grant?.level);
    if (!access) throw new NotFoundException('Không tìm thấy project');
    return {
      actor,
      access,
      targetRole: locked.find((account) => account.id === targetId)?.role,
    };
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
