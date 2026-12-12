// [CodeFlow · backend Studio]
// Ghi nhật ký mỗi lần cấp, đổi, thu hồi quyền chia sẻ project để truy vết ai đã làm gì.

import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

type AuditEntry = {
  actorId: string;
  targetUserId: string;
  detail?: Prisma.InputJsonObject;
} & (
  | {
      action: 'grant.create' | 'grant.update' | 'grant.revoke';
      projectId: string;
    }
  | { action: 'user.create' | 'user.role.update'; projectId?: never }
);

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** Nhận `tx` để ghi cùng transaction với thay đổi được ghi log */
  record(entry: AuditEntry, tx: Prisma.TransactionClient = this.prisma) {
    return tx.auditLog.create({ data: entry });
  }

  listForProject(projectId: string, limit = 50) {
    return this.prisma.auditLog.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}
