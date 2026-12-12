import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Redis } from 'ioredis';
import type { ConfigService } from '../../config/config.service';
import { RateLimitGuard } from './rate-limit.guard';

describe('Giới hạn yêu cầu Studio', () => {
  function fixture(scope?: 'generate' | 'login') {
    const evalScript = jest.fn();
    const redis = { eval: evalScript } as unknown as Redis;
    const reflector = new Reflector();
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(scope);
    const config = {
      env: {
        RATE_LIMIT_PER_MIN: 100,
        LOGIN_RATE_LIMIT_PER_MIN: 10,
        GENERATE_RATE_LIMIT_PER_MIN: 5,
      },
    } as ConfigService;
    const setHeader = jest.fn();
    const context = {
      getHandler: () => () => undefined,
      getClass: () => RateLimitGuard,
      switchToHttp: () => ({
        getRequest: () => ({ ip: '127.0.0.1' }),
        getResponse: () => ({ setHeader }),
      }),
    } as unknown as ExecutionContext;
    return {
      guard: new RateLimitGuard(redis, reflector, config),
      context,
      evalScript,
      setHeader,
    };
  }

  it('dùng một lệnh Redis để đếm, đặt hạn và trả Retry-After khi vượt giới hạn', async () => {
    const { guard, context, evalScript, setHeader } = fixture('login');
    evalScript.mockResolvedValueOnce([10, 30]).mockResolvedValueOnce([11, 29]);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    await expect(guard.canActivate(context)).rejects.toMatchObject({
      status: 429,
    });
    expect(evalScript).toHaveBeenCalledTimes(2);
    expect(evalScript).toHaveBeenCalledWith(
      expect.stringContaining('EXPIRE'),
      1,
      'rate:login:127.0.0.1',
      60,
    );
    expect(setHeader).toHaveBeenCalledWith('Retry-After', '29');
  });

  it('Redis lỗi thì chặn đăng nhập và Generate, vẫn cho tuyến thông thường', async () => {
    for (const scope of ['login', 'generate', undefined] as const) {
      const { guard, context, evalScript } = fixture(scope);
      evalScript.mockRejectedValue(new Error('Redis offline'));
      if (scope) {
        await expect(guard.canActivate(context)).rejects.toMatchObject({
          status: 503,
        });
      } else {
        await expect(guard.canActivate(context)).resolves.toBe(true);
      }
    }
  });
});
