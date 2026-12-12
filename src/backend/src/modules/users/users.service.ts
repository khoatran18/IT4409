// [CodeFlow · backend Studio]
// Nghiệp vụ quản lý tài khoản Studio: tạo, đổi role (không tự đổi role của mình), khóa tài khoản,
// thu hồi phiên đăng nhập.

import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hash } from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma, type User } from '../../generated/prisma/client';
import type { Role } from '../../common/types';
import { roleRank } from '../../common/policies/project-access';
import { AuditService } from '../audit/audit.service';

export type PublicUser = Pick<User, 'id' | 'email' | 'role'>;
export const BCRYPT_ROUNDS = 10;

export function toPublicUser(user: PublicUser): PublicUser {
  return { id: user.id, email: user.email, role: user.role };
}

/** Khóa theo cùng thứ tự để đổi role và làm mới phiên không giữ khóa chéo nhau. */
export function lockUsers(tx: Prisma.TransactionClient, ids: string[]) {
  return tx.$queryRaw<Pick<User, 'id' | 'role'>[]>`
    SELECT id, role FROM users WHERE id IN (${Prisma.join(ids)})
    ORDER BY id FOR UPDATE
  `;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  findById(id: string) {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }

  list() {
    return this.prisma.user.findMany({
      select: { id: true, email: true, role: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async createAccount(
    email: string,
    password: string,
    role: Role,
    actorId?: string,
  ) {
    const passwordHash = await hash(password, BCRYPT_ROUNDS);
    return this.prisma.$transaction(async (tx) => {
      if (actorId) {
        const [actor] = await lockUsers(tx, [actorId]);
        this.assertAdmin(actor?.role);
      } else if (role !== 'user') {
        throw new ForbiddenException('Không đủ quyền tạo tài khoản này');
      }

      const user = await tx.user.create({
        data: { email, passwordHash, role },
      });
      await this.audit.record(
        {
          action: 'user.create',
          actorId: actorId ?? user.id,
          targetUserId: user.id,
          detail: { role },
        },
        tx,
      );
      return toPublicUser(user);
    });
  }

  async updateRole(actorId: string, id: string, role: Role) {
    if (actorId === id) {
      throw new ForbiddenException('Không thể đổi role của chính mình');
    }

    return this.prisma.$transaction(async (tx) => {
      // Kiểm tra lại admin dưới khóa: hai admin hạ quyền nhau chỉ một giao dịch thành công.
      const locked = await lockUsers(tx, [actorId, id]);
      this.assertAdmin(locked.find((user) => user.id === actorId)?.role);
      const target = locked.find((user) => user.id === id);
      if (!target) throw new NotFoundException('Không tìm thấy tài khoản');
      const where = { id };
      if (target.role === role) {
        return toPublicUser(await tx.user.findUniqueOrThrow({ where }));
      }

      const user = await tx.user.update({ where, data: { role } });
      const higherRoles = (['admin', 'staff'] as const).filter(
        (memberRole) => roleRank(memberRole) > roleRank(role),
      );
      if (higherRoles.length > 0) {
        await tx.workspaceMember.updateMany({
          where: { userId: id, role: { in: higherRoles } },
          data: { role },
        });
      }
      // Nâng role lại không tự khôi phục những grant sửa cũ.
      if (role === 'user' || target.role === 'user') {
        await tx.projectGrant.updateMany({
          where: { userId: id, level: 'edit' },
          data: { level: 'view' },
        });
      }
      await tx.refreshToken.deleteMany({ where: { userId: id } });
      await this.audit.record(
        {
          action: 'user.role.update',
          actorId,
          targetUserId: id,
          detail: { previousRole: target.role, role },
        },
        tx,
      );
      return toPublicUser(user);
    });
  }

  private assertAdmin(role: Role | undefined) {
    if (role !== 'admin')
      throw new ForbiddenException('Không đủ quyền quản trị');
  }
}
