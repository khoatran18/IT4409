import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { PrismaService } from '../../prisma/prisma.service';
import type { AppRequest } from '../types';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('Role trong access token', () => {
  it('chỉ nhận chữ ký HS256 còn hạn và role trùng tài khoản trong DB', async () => {
    const id = '2116997a-0eda-4155-99ae-33caa2f43c95';
    const jwt = new JwtService({ secret: 'test-jwt-signing-key' });
    const findUnique = jest.fn();
    const prisma = { user: { findUnique } } as unknown as PrismaService;
    const guard = new JwtAuthGuard(jwt, new Reflector(), prisma);
    const claims = { sub: id, role: 'admin' };
    const token = await jwt.signAsync(claims, { expiresIn: 60 });
    const req = { headers: { authorization: `Bearer ${token}` } } as AppRequest;
    const context = {
      getHandler: () => () => null,
      getClass: () => JwtAuthGuard,
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext;

    findUnique.mockResolvedValue({ id, role: 'admin' });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(req.user).toEqual({ id, role: 'admin' });

    findUnique.mockResolvedValue({ id, role: 'user' });
    await expect(guard.canActivate(context)).rejects.toMatchObject({
      status: 401,
    });
    findUnique.mockResolvedValue(null);
    await expect(guard.canActivate(context)).rejects.toMatchObject({
      status: 401,
    });

    findUnique.mockClear();
    for (const invalid of [
      await jwt.signAsync(claims, { expiresIn: -1 }),
      await jwt.signAsync(claims, { expiresIn: 60, algorithm: 'HS512' }),
      await jwt.signAsync(claims, {
        expiresIn: 60,
        secret: 'wrong-key-for-test',
      }),
      await jwt.signAsync(claims),
    ]) {
      req.headers.authorization = `Bearer ${invalid}`;
      await expect(guard.canActivate(context)).rejects.toMatchObject({
        status: 401,
      });
    }
    expect(findUnique).not.toHaveBeenCalled();
  });
});
