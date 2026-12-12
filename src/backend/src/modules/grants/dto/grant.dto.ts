// [CodeFlow · backend Studio]
// Kiểu dữ liệu vào khi cấp quyền chia sẻ project.

import { IsIn } from 'class-validator';
import { UserLookupDto } from '../../../common/validation/fields';

export class CreateGrantDto extends UserLookupDto {
  @IsIn(['view', 'edit'], { message: 'Chọn quyền xem hoặc sửa' })
  level: 'view' | 'edit';
}
