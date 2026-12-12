// [CodeFlow · backend Studio]
// Module chia sẻ project của Studio.

import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { ProjectsModule } from '../projects/projects.module';
import { GrantsController } from './grants.controller';
import { GrantsService } from './grants.service';

@Module({
  imports: [ProjectsModule, AuditModule],
  controllers: [GrantsController],
  providers: [GrantsService],
})
export class GrantsModule {}
