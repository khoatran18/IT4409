// [CodeFlow · backend Studio]
// Script seed cho Studio: tạo tài khoản dev (admin, staff, user), workspace và các project mẫu từ
// package schema. Không chạy ở production.

import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { hash } from 'bcryptjs';
import {
  inventorySample,
  schoolAdminSample,
  shopSample,
  type ProjectSchema,
} from '@codeflow/schema';
import {
  AccessLevel,
  Prisma,
  PrismaClient,
  Role,
} from './generated/prisma/client';

// Tài khoản chỉ dùng khi phát triển; không chạy được khi NODE_ENV=production.
const DEV_ACCOUNTS: { email: string; password: string; role: Role }[] = [
  { email: 'admin@codeflow.local', password: 'Admin@12345', role: Role.admin },
  { email: 'staff@codeflow.local', password: 'Staff@12345', role: Role.staff },
  { email: 'user@codeflow.local', password: 'User@12345', role: Role.user },
];

// Dữ liệu mock: workspace + project dựng từ 3 schema mẫu của package schema.
const MOCK_WORKSPACES = ['Khoa CNTT', 'Phòng Kế hoạch'];

const MOCK_PROJECTS: {
  name: string;
  workspace?: string;
  sample: ProjectSchema;
  shareWith?: AccessLevel;
}[] = [
  {
    name: 'Quản lý sinh viên',
    workspace: 'Khoa CNTT',
    sample: schoolAdminSample,
    shareWith: AccessLevel.edit,
  },
  {
    name: 'Quản lý kho hàng',
    workspace: 'Phòng Kế hoạch',
    sample: inventorySample,
    shareWith: AccessLevel.view,
  },
  { name: 'Cửa hàng online', workspace: 'Phòng Kế hoạch', sample: shopSample },
  { name: 'Dự án cá nhân', sample: schoolAdminSample },
];

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Không chạy seed tài khoản dev trong production');
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    const users = new Map<string, string>();
    for (const { email, password, role } of DEV_ACCOUNTS) {
      const passwordHash = await hash(password, 10);
      const user = await prisma.user.upsert({
        where: { email },
        update: { passwordHash, role },
        create: { email, passwordHash, role },
      });
      users.set(role, user.id);
      console.log(`${role.padEnd(5)} ${email}  /  ${password}`);
    }
    await seedMock(prisma, users);
  } finally {
    await prisma.$disconnect();
  }
}

async function seedMock(prisma: PrismaClient, users: Map<string, string>) {
  const admin = users.get(Role.admin)!;
  const staff = users.get(Role.staff)!;
  const user = users.get(Role.user)!;

  const workspaces = new Map<string, string>();
  for (const name of MOCK_WORKSPACES) {
    const found = await prisma.workspace.findFirst({ where: { name } });
    const ws =
      found ??
      (await prisma.workspace.create({ data: { name, createdBy: admin } }));
    workspaces.set(name, ws.id);
    for (const [userId, role] of [
      [staff, Role.staff],
      [user, Role.user],
    ] as const) {
      await prisma.workspaceMember.upsert({
        where: { workspaceId_userId: { workspaceId: ws.id, userId } },
        update: {},
        create: { workspaceId: ws.id, userId, role },
      });
    }
  }

  for (const { name, workspace, sample, shareWith } of MOCK_PROJECTS) {
    const schema = {
      ...structuredClone(sample),
      meta: { ...sample.meta, name },
    } as unknown as Prisma.InputJsonValue;
    const found = await prisma.project.findFirst({
      where: { name, ownerId: staff },
    });
    // Chạy lại seed đặt schema của project mock về bản mẫu mới nhất (tăng version để Studio báo xung đột nếu đang mở bản cũ)
    const project = found
      ? await prisma.project.update({
          where: { id: found.id },
          data: { schema, version: { increment: 1 } },
        })
      : await prisma.project.create({
          data: {
            name,
            ownerId: staff,
            workspaceId: workspace ? workspaces.get(workspace) : null,
            schema,
          },
        });
    if (shareWith) {
      await prisma.projectGrant.upsert({
        where: { projectId_userId: { projectId: project.id, userId: user } },
        update: { level: shareWith },
        create: {
          projectId: project.id,
          userId: user,
          level: shareWith,
          grantedBy: staff,
        },
      });
    }
  }
  console.log(
    `mock: ${MOCK_WORKSPACES.length} workspace, ${MOCK_PROJECTS.length} project (chủ sở hữu: staff@codeflow.local)`,
  );
}

void main();
