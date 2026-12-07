import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';

const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class CreateWorkspaceDto {
  @IsString()
  @IsNotEmpty({ message: 'Tên workspace không được để trống' })
  @MaxLength(100)
  name: string;
}

/** Chỉ định người dùng bằng `userId` hoặc `email` (giao diện chỉ biết email) */
export class AddMemberDto {
  @ValidateIf((o: AddMemberDto) => !o.email)
  @IsUUID()
  userId?: string;

  @ValidateIf((o: AddMemberDto) => !o.userId)
  @Transform(normalizeEmail)
  @IsEmail({}, { message: 'Email không đúng định dạng' })
  email?: string;

  @IsOptional()
  @IsIn(['admin', 'staff', 'user'])
  role?: 'admin' | 'staff' | 'user';
}
