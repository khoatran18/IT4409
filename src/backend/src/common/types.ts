// [CodeFlow · backend Studio]
// Kiểu dùng chung của Studio API: Role (admin, staff, user), AuthUser và Request có kèm user.

import type { Request } from 'express';

export type Role = 'admin' | 'staff' | 'user';

export interface AuthUser {
  id: string;
  role: Role;
}

export type AppRequest = Request & { id?: string; user?: AuthUser };
