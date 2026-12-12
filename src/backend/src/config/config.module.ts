// [CodeFlow · backend Studio]
// Module cấu hình của Studio, cho phép inject ConfigService ở mọi nơi.

import { Global, Module } from '@nestjs/common';
import { ConfigService } from './config.service';

@Global()
@Module({
  providers: [ConfigService],
  exports: [ConfigService],
})
export class ConfigModule {}
