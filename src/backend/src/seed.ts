import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { hash } from 'bcryptjs';
import { PrismaClient, Role } from './generated/prisma/client';

// Tài khoản chỉ dùng khi phát triển; không chạy được khi NODE_ENV=production.
const DEV_ACCOUNTS: { email: string; password: string; role: Role }[] = [
  { email: 'admin@codeflow.local', password: 'Admin@12345', role: Role.admin },
  { email: 'staff@codeflow.local', password: 'Staff@12345', role: Role.staff },
  { email: 'user@codeflow.local', password: 'User@12345', role: Role.user },
];

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Không chạy seed tài khoản dev trong production');
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    for (const { email, password, role } of DEV_ACCOUNTS) {
      const passwordHash = await hash(password, 10);
      await prisma.user.upsert({
        where: { email },
        update: { passwordHash, role },
        create: { email, passwordHash, role },
      });
      console.log(`${role.padEnd(5)} ${email}  /  ${password}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

void main();
