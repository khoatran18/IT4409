import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hash } from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import type { User } from '../../generated/prisma/client';
import type { Role } from '../../common/types';

export type PublicUser = Pick<User, 'id' | 'email' | 'role'>;

const BCRYPT_ROUNDS = 10;

export function toPublicUser(user: User): PublicUser {
  return { id: user.id, email: user.email, role: user.role };
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string) {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }

  create(email: string, passwordHash: string) {
    return this.prisma.user.create({ data: { email, passwordHash } });
  }

  /** Danh sách tài khoản (không bao giờ trả passwordHash) */
  list() {
    return this.prisma.user.findMany({
      select: { id: true, email: true, role: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** Tạo tài khoản với role chỉ định (dùng cho admin); khác `create` chỉ sinh role mặc định `user` */
  async createAccount(email: string, password: string, role: Role) {
    if (await this.findByEmail(email)) {
      throw new ConflictException('Email đã được đăng ký');
    }
    const user = await this.prisma.user.create({
      data: { email, passwordHash: await hash(password, BCRYPT_ROUNDS), role },
    });
    return toPublicUser(user);
  }

  /**
   * Admin đổi role của tài khoản khác (không tự đổi role của mình, tránh mất quyền quản trị).
   * Thu hồi refresh token để role mới có hiệu lực ngay khi tài khoản đó đăng nhập lại.
   */
  async updateRole(actorId: string, id: string, role: Role) {
    if (actorId === id) {
      throw new ForbiddenException('Không thể đổi role của chính mình');
    }
    const target = await this.findById(id);
    if (!target) throw new NotFoundException('Không tìm thấy tài khoản');
    if (target.role === role) return toPublicUser(target);
    const [user] = await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { role } }),
      this.prisma.refreshToken.deleteMany({ where: { userId: id } }),
    ]);
    return toPublicUser(user);
  }
}
