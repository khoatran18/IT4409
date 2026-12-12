// [CodeFlow · backend Studio]
// Kiểu dữ liệu vào cho tạo workspace và thêm thành viên.

import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { UserLookupDto } from '../../../common/validation/fields';

export class CreateWorkspaceDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Tên workspace phải là văn bản' })
  @IsNotEmpty({ message: 'Tên workspace không được để trống' })
  @MaxLength(100, { message: 'Tên workspace tối đa 100 ký tự' })
  name: string;
}

export class AddMemberDto extends UserLookupDto {
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsIn(['admin', 'staff', 'user'], {
    message: 'Role phải là admin, staff hoặc user',
  })
  role?: 'admin' | 'staff' | 'user';
}
