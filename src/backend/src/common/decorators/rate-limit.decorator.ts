// [CodeFlow · backend Studio]
// Decorator chọn mức giới hạn request cho từng route của Studio.

import { SetMetadata } from '@nestjs/common';

export const RATE_LIMIT_KEY = 'rateLimit';
export type RateLimitScope = 'login' | 'generate';
export const RateLimit = (scope: RateLimitScope) =>
  SetMetadata(RATE_LIMIT_KEY, scope);
