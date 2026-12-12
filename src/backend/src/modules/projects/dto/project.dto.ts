// [CodeFlow · backend Studio]
// Kiểu dữ liệu vào cho tạo project, lưu schema và tham số danh sách của Studio.

import { Transform } from 'class-transformer';
import {
  IsInt,
  IsUUID,
  IsNotEmpty,
  IsObject,
  IsString,
  Max,
  Min,
  ValidateIf,
  ValidateBy,
} from 'class-validator';
import { MAX_DB_INT } from '../../../common/validation/fields';
import { LIMITS } from '../../../schema-validator/db-limits';

const MAX_PAGE_SIZE = 100;
// Prisma nhận offset kiểu Int nên page lớn nhất phải an toàn ở mọi pageSize.
const MAX_PAGE = Math.floor(MAX_DB_INT / MAX_PAGE_SIZE) + 1;

function DecimalQuery(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^[0-9]+$/.test(value) ? Number(value) : value,
  );
}

export class CreateProjectDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Tên project phải là văn bản' })
  @IsNotEmpty({ message: 'Tên project không được để trống' })
  @ValidateBy({
    name: 'projectNameLength',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'string' && value.length <= LIMITS.projectName,
      defaultMessage: () => `Tên project tối đa ${LIMITS.projectName} ký tự`,
    },
  })
  name: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsUUID('all', { message: 'ID workspace không hợp lệ' })
  workspaceId?: string;
}

export class UpdateProjectDto {
  @IsObject({ message: 'Schema phải là đối tượng' })
  schema: Record<string, unknown>;

  @IsInt({ message: 'Phiên bản phải là số nguyên' })
  @Min(1, { message: 'Phiên bản không hợp lệ' })
  @Max(MAX_DB_INT, { message: 'Phiên bản không hợp lệ' })
  version: number;
}

export class ListProjectsQuery {
  @DecimalQuery()
  @IsInt({ message: 'Trang phải là số nguyên' })
  @Min(1, { message: 'Trang phải từ 1 trở lên' })
  @Max(MAX_PAGE, { message: 'Số trang quá lớn' })
  page: number = 1;

  @DecimalQuery()
  @IsInt({ message: 'Số mục mỗi trang phải là số nguyên' })
  @Min(1, { message: 'Số mục mỗi trang phải từ 1 trở lên' })
  @Max(MAX_PAGE_SIZE, { message: `Mỗi trang tối đa ${MAX_PAGE_SIZE} mục` })
  pageSize: number = 10;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsUUID('all', { message: 'ID workspace không hợp lệ' })
  workspaceId?: string;
}
