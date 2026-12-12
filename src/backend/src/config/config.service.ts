// [CodeFlow · backend Studio]
// Dịch vụ đọc biến môi trường đã được kiểm tra (env.ts) cho Studio.

import { Injectable } from '@nestjs/common';
import 'dotenv/config';
import { Env, validateEnv } from './env';

@Injectable()
export class ConfigService {
  readonly env: Env = validateEnv(process.env);
}
