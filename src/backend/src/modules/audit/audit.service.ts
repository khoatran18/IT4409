import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface AuditEntry {
  action: 'grant.create' | 'grant.update' | 'grant.revoke';
  actorId: string;
  projectId: string;
  targetUserId: string;
  detail?: Prisma.InputJsonObject;
}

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
