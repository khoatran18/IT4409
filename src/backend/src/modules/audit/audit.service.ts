// [CodeFlow · backend Studio]
// Ghi nhật ký tạo project, cấp/đổi/thu hồi quyền chia sẻ và thao tác tài khoản để truy vết ai đã làm gì.

import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

type AuditEntry = {
  actorId: string;
  detail?: Prisma.InputJsonObject;
} & (
  | {
      action: 'grant.create' | 'grant.update' | 'grant.revoke';
      projectId: string;
      targetUserId: string;
    }
  | {
      action: 'user.create' | 'user.role.update';
      projectId?: never;
      targetUserId: string;
    }
  | { action: 'project.create'; projectId: string; targetUserId?: never }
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
      // Chỉ lịch sử chia sẻ cho hộp thoại Chia sẻ, không lẫn các hành động khác của project
      where: { projectId, action: { startsWith: 'grant.' } },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}
