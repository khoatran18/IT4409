// [CodeFlow · backend Studio]
// Decorator khai báo role được phép gọi một route của Studio.

import { SetMetadata } from '@nestjs/common';
import { Role } from '../types';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
