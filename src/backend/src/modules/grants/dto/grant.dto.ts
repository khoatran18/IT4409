import { IsIn } from 'class-validator';
import { UserLookupDto } from '../../../common/validation/fields';

export class CreateGrantDto extends UserLookupDto {
  @IsIn(['view', 'edit'], { message: 'Chọn quyền xem hoặc sửa' })
  level: 'view' | 'edit';
}
