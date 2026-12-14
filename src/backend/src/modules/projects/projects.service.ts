// [CodeFlow · backend Studio]
// Nghiệp vụ project: lưu Project Schema (JSON) vào Postgres có version để phát hiện xung đột, kiểm
// tra quyền sửa trong transaction có khóa dòng.

import {
  ConflictException,
  ForbiddenException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ProjectSchema } from '@codeflow/schema';
import { ApiException } from '../../common/filters/all-exceptions.filter';
import { Paginated } from '../../common/interceptors/response.interceptor';
import {
  AccessLevel,
  effectiveAccess,
  hasProjectAccess,
} from '../../common/policies/project-access';
import { AuthUser } from '../../common/types';
import type { Prisma, Project } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { validateDraft } from '../../schema-validator';
import { AuditService } from '../audit/audit.service';

type ProjectSummary = Omit<Project, 'schema'> & { access: AccessLevel };
type ProjectWithAccess = Project & { access: AccessLevel };

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(
    user: AuthUser,
    page: number,
    pageSize: number,
    workspaceId?: string,
  ): Promise<Paginated<ProjectSummary>> {
    const visible =
      user.role === 'admin'
        ? {}
        : {
            OR: [
              { ownerId: user.id },
              { grants: { some: { userId: user.id } } },
            ],
          };
    const where = workspaceId ? { AND: [visible, { workspaceId }] } : visible;
    const [total, rows] = await Promise.all([
      this.prisma.project.count({ where }),
      this.prisma.project.findMany({
        where,
        omit: { schema: true },
        include: { grants: { where: { userId: user.id } } },
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    const data = rows.map(({ grants, ...project }) => ({
      ...project,
      access: effectiveAccess(user, project, grants[0]?.level) ?? 'view',
    }));
    return { data, meta: { page, pageSize, total } };
  }

  async create(user: AuthUser, name: string, workspaceId?: string) {
    const schema = parseDraft({ meta: { name } }, true);
    if (workspaceId) await this.assertCanUseWorkspace(user, workspaceId);
    const project = await this.prisma.$transaction(async (tx) => {
      const created = await tx.project.create({
        data: {
          name,
          ownerId: user.id,
          workspaceId,
          schema: schema as unknown as Prisma.InputJsonObject,
        },
      });
      await this.audit.record(
        { action: 'project.create', actorId: user.id, projectId: created.id },
        tx,
      );
      return created;
    });
    return { ...project, access: 'edit' as const };
  }

  get(user: AuthUser, id: string) {
    return this.findAccessible(user, id, 'view');
  }

  getForEdit(user: AuthUser, id: string) {
    return this.findAccessible(user, id, 'edit');
  }

  async save(user: AuthUser, id: string, schema: unknown, version: number) {
    const parsed = parseDraft(schema);

    // Khóa dòng project rồi mới kiểm tra quyền và ghi: thu hồi quyền chạy cùng lúc (grants dùng cùng khóa)
    // không thể lọt giữa bước kiểm tra và bước ghi.
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM projects WHERE id = ${id} FOR UPDATE`;
      const found = await this.findWithAccess(user, id, tx);
      if (!found) throw new NotFoundException('Không tìm thấy project');
      if (!hasProjectAccess(user, found.project, 'edit', found.access)) {
        throw new ForbiddenException('Không đủ quyền sửa project này');
      }
      const updated = await tx.project.updateMany({
        where: { id, version },
        data: {
          name: parsed.meta.name,
          schema: parsed as unknown as Prisma.InputJsonObject,
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) {
        throw new ConflictException(
          'Project đã được thay đổi ở nơi khác, hãy tải lại',
        );
      }
    });
    return this.findAccessible(user, id, 'edit');
  }

  async remove(id: string) {
    const result = await this.prisma.project.deleteMany({ where: { id } });
    if (result.count === 0)
      throw new NotFoundException('Không tìm thấy project');
  }

  /** Project kèm quyền thực tế của user; null nếu không xem được. */
  async findWithAccess(
    user: AuthUser,
    id: string,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const found = await db.project.findUnique({
      where: { id },
      include: { grants: { where: { userId: user.id } } },
    });
    if (!found) return null;
    const { grants, ...project } = found;
    const access = effectiveAccess(user, project, grants[0]?.level);
    return access ? { project, access } : null;
  }

  private async assertCanUseWorkspace(user: AuthUser, workspaceId: string) {
    const workspace = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: { members: { where: { userId: user.id } } },
    });
    if (!workspace) throw new NotFoundException('Không tìm thấy workspace');
    if (user.role !== 'admin' && workspace.members.length === 0) {
      throw new ForbiddenException('Bạn không thuộc workspace này');
    }
  }

  private async findAccessible(
    user: AuthUser,
    id: string,
    level: AccessLevel,
  ): Promise<ProjectWithAccess> {
    const found = await this.findWithAccess(user, id);
    // không tiết lộ project tồn tại với người không có quyền xem
    if (!found) throw new NotFoundException('Không tìm thấy project');
    if (!hasProjectAccess(user, found.project, level, found.access)) {
      throw new ForbiddenException('Không đủ quyền sửa project này');
    }
    return { ...found.project, access: found.access };
  }
}

function parseDraft(input: unknown, create = false): ProjectSchema {
  const parsed = validateDraft(input);
  if ('schema' in parsed) return parsed.schema;
  throw new ApiException(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'Dự án có thông tin không hợp lệ',
    parsed.errors.map(({ path, message }) => ({
      path:
        create && path === 'meta.name'
          ? 'name'
          : ['schema', path.replace(/\[(\d+)\]/g, '.$1')]
              .filter(Boolean)
              .join('.'),
      message,
    })),
  );
}
