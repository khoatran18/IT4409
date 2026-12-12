// [CodeFlow · backend Studio]
// Nối project đã lưu với bộ sinh code: lấy schema, kiểm tra quyền, sinh secret mới, gọi pipeline
// và đổi lỗi schema thành 422 có chi tiết.

import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException } from '../../common/filters/all-exceptions.filter';
import type { AuthUser } from '../../common/types';
import {
  generate as generateFiles,
  generateZip,
  type GeneratedZip,
} from '../../generator/pipeline';
import { generateSecrets } from '../../generator/secrets';
import { SchemaValidationError } from '../../generator/types';
import { validateProject } from '../../schema-validator';
import { ProjectsService } from '../projects/projects.service';
import type { GenerateDto } from './dto/generate.dto';

@Injectable()
export class GenerateService {
  constructor(private readonly projects: ProjectsService) {}

  async validate(user: AuthUser, projectId: string) {
    const project = await this.projects.get(user, projectId);
    const { valid, errors, warnings } = validateProject(project.schema);
    return { valid, errors, warnings };
  }

  /**
   * Xem trước các file sẽ sinh (tab "Xem code"), chỉ cần quyền xem.
   * Dùng giá trị điền sẵn thay cho secret và tài khoản admin nên không lộ gì thật.
   */
  async preview(user: AuthUser, projectId: string) {
    const project = await this.projects.get(user, projectId);
    try {
      return await generateFiles(project.schema);
    } catch (err) {
      throw this.asApiError(err);
    }
  }

  /** Secret sinh mới mỗi lần; tài khoản admin chỉ đi vào zip, không ghi DB hay log */
  async generate(
    user: AuthUser,
    projectId: string,
    dto: GenerateDto,
  ): Promise<GeneratedZip> {
    const project = await this.projects.getForEdit(user, projectId);
    try {
      return await generateZip(project.schema, {
        deploy: {
          secrets: generateSecrets(),
          admin: { email: dto.adminEmail, password: dto.adminPassword },
        },
      });
    } catch (err) {
      throw this.asApiError(err);
    }
  }

  private asApiError(err: unknown) {
    if (err instanceof SchemaValidationError) {
      return new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Schema không hợp lệ',
        err.issues,
      );
    }
    return err;
  }
}
