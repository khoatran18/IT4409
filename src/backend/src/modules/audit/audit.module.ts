// [CodeFlow · backend Studio]
// Module nhật ký kiểm toán của Studio.

import { Module } from '@nestjs/common';
import { AuditService } from './audit.service';

@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
