// [CodeFlow · backend Studio]
// Decorator đánh dấu route công khai, không cần đăng nhập (đăng nhập, đăng ký, health).

import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
