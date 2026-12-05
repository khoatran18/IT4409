import {
  ConflictException,
  ForbiddenException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createEmptyProject, projectSchema } from '@codeflow/schema';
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

type ProjectSummary = Omit<Project, 'schema'> & { access: AccessLevel };
type ProjectWithAccess = Project & { access: AccessLevel };

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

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
    if (workspaceId) await this.assertCanUseWorkspace(user, workspaceId);
    const project = await this.prisma.project.create({
      data: {
        name,
        ownerId: user.id,
        workspaceId,
        schema: createEmptyProject(name) as unknown as Prisma.InputJsonObject,
      },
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
    await this.findAccessible(user, id, 'edit');

    const parsed = projectSchema.safeParse(schema);
    if (!parsed.success) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Schema không hợp lệ',
        parsed.error.issues.map((issue) => ({
          path: ['schema', ...issue.path].join('.'),
          message: issue.message,
        })),
      );
    }

    const updated = await this.prisma.project.updateMany({
      where: { id, version },
      data: {
        name: parsed.data.meta.name,
        schema: parsed.data as unknown as Prisma.InputJsonObject,
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) {
      throw new ConflictException(
        'Project đã được thay đổi ở nơi khác, hãy tải lại',
      );
    }
    return this.findAccessible(user, id, 'edit');
  }

  async remove(id: string) {
    const result = await this.prisma.project.deleteMany({ where: { id } });
    if (result.count === 0)
      throw new NotFoundException('Không tìm thấy project');
  }

  /** Project kèm quyền thực tế của user; null nếu không xem được. */
  async findWithAccess(user: AuthUser, id: string) {
    const found = await this.prisma.project.findUnique({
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
