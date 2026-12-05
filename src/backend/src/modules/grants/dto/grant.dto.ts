import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsUUID, ValidateIf } from 'class-validator';

const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class CreateGrantDto {
  @ValidateIf((o: CreateGrantDto) => !o.email)
  @IsUUID()
  userId?: string;

  @ValidateIf((o: CreateGrantDto) => !o.userId)
  @Transform(normalizeEmail)
  @IsEmail({}, { message: 'Email không đúng định dạng' })
  email?: string;

  @IsIn(['view', 'edit'], { message: 'level phải là view hoặc edit' })
  level: 'view' | 'edit';
}
