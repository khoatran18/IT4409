// [CodeFlow · backend Studio]
// Nghiệp vụ xác thực của Studio: băm mật khẩu (bcrypt), phát access và refresh token, xoay vòng
// refresh token trong transaction, thu hồi phiên.

import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { durationToMs } from '../../config/env';
import { ConfigService } from '../../config/config.service';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  lockUsers,
  PublicUser,
  toPublicUser,
  UsersService,
} from '../users/users.service';

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  user: PublicUser;
}

// Tốn cùng số vòng bcrypt khi email không tồn tại để giảm chênh lệch thời gian.
const DUMMY_HASH =
  '$2b$10$EIk/ah3gUNbAoOtasPzSr.oib6yLW7Z7.DFT3OtvLl.zrcdobudRu';
const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(email: string, password: string): Promise<AuthResult> {
    const user = await this.users.createAccount(email, password, 'user');
    return this.issueForCurrentRole(user);
  }

  async login(email: string, password: string): Promise<AuthResult> {
    const user = await this.users.findByEmail(email);
    const valid = await compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !valid) {
      throw new UnauthorizedException('Email hoặc mật khẩu không đúng');
    }
    return this.issueForCurrentRole(user);
  }

  private issueForCurrentRole(user: PublicUser) {
    return this.prisma.$transaction(async (tx) => {
      const [current] = await lockUsers(tx, [user.id]);
      if (!current) throw new UnauthorizedException('Tài khoản không tồn tại');
      return this.issueTokens(
        { ...toPublicUser(user), role: current.role },
        tx,
      );
    });
  }

  async refresh(refreshToken: string): Promise<AuthResult> {
    const invalid = () =>
      new UnauthorizedException('Refresh token không hợp lệ hoặc đã hết hạn');
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
      select: { id: true, userId: true },
    });
    if (!stored) throw invalid();

    return this.prisma.$transaction(async (tx) => {
      // Khóa tài khoản trước để đổi role không thể thu hồi giữa hai bước xoay token.
      const [current] = await lockUsers(tx, [stored.userId]);
      if (!current) throw invalid();

      const now = new Date();
      const revoked = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null, expiresAt: { gt: now } },
        data: { revokedAt: now },
      });
      if (revoked.count === 0) throw invalid();
      const user = await tx.user.findUniqueOrThrow({
        where: { id: current.id },
      });
      return this.issueTokens(user, tx);
    });
  }

  async logout(userId: string, refreshToken: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, tokenHash: sha256(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async me(userId: string): Promise<PublicUser> {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('Tài khoản không tồn tại');
    return toPublicUser(user);
  }

  private async issueTokens(
    user: PublicUser,
    tx: Prisma.TransactionClient,
  ): Promise<AuthResult> {
    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      role: user.role,
    });
    const refreshToken = randomBytes(48).toString('base64url');
    await tx.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(refreshToken),
        expiresAt: new Date(
          Date.now() + durationToMs(this.config.env.JWT_REFRESH_TTL),
        ),
      },
    });
    return { accessToken, refreshToken, user: toPublicUser(user) };
  }
}
