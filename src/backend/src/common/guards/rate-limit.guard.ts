// [CodeFlow · backend Studio]
// Guard giới hạn số request của Studio bằng Redis (đăng nhập, generate chặt hơn). Redis lỗi thì
// các route nhạy cảm từ chối.

import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { Redis } from 'ioredis';
import { ConfigService } from '../../config/config.service';
import { REDIS } from '../../redis/redis.module';
import {
  RATE_LIMIT_KEY,
  RateLimitScope,
} from '../decorators/rate-limit.decorator';
import { AppRequest } from '../types';

const WINDOW_SECONDS = 60;
// Gắn TTL cùng lần tăng để Redis không giữ khóa quá hạn nếu request bị ngắt.
const INCREMENT_WINDOW = `
  local count = redis.call('INCR', KEYS[1])
  if redis.call('TTL', KEYS[1]) < 0 then
    redis.call('EXPIRE', KEYS[1], ARGV[1])
  end
  return {count, redis.call('TTL', KEYS[1])}
`;

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
  ) {}

  private limitOf(scope: RateLimitScope | 'default'): number {
    const { env } = this.config;
    if (scope === 'login') return env.LOGIN_RATE_LIMIT_PER_MIN;
    if (scope === 'generate') return env.GENERATE_RATE_LIMIT_PER_MIN;
    return env.RATE_LIMIT_PER_MIN;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<AppRequest>();
    const res = http.getResponse<Response>();

    const scope =
      this.reflector.getAllAndOverride<RateLimitScope | undefined>(
        RATE_LIMIT_KEY,
        [context.getHandler(), context.getClass()],
      ) ?? 'default';
    const limit = this.limitOf(scope);

    const key = `rate:${scope}:${req.ip}`;
    let count: number;
    let ttl: number;
    try {
      [count, ttl] = (await this.redis.eval(
        INCREMENT_WINDOW,
        1,
        key,
        WINDOW_SECONDS,
      )) as [number, number];
    } catch {
      this.logger.warn('Không kiểm tra được giới hạn yêu cầu qua Redis');
      if (scope === 'login' || scope === 'generate') {
        throw new HttpException(
          'Dịch vụ tạm thời gián đoạn',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      return true;
    }

    if (count > limit) {
      res.setHeader('Retry-After', String(ttl > 0 ? ttl : WINDOW_SECONDS));
      throw new HttpException(
        'Quá nhiều yêu cầu',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
