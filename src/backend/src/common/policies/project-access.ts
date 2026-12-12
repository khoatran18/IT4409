// [CodeFlow · backend Studio]
// Luật quyền truy cập project của Studio: admin và chủ sở hữu có quyền sửa, người khác theo grant
// view hoặc edit; so thứ bậc role khi cấp quyền.

import type { AuthUser, Role } from '../types';

export type AccessLevel = 'view' | 'edit';

const ROLE_RANK: Record<Role, number> = { user: 0, staff: 1, admin: 2 };
const LEVEL_RANK: Record<AccessLevel, number> = { view: 0, edit: 1 };

export function roleRank(role: Role): number {
  return ROLE_RANK[role];
}

/** Quyền thực tế của user trên project: admin và chủ sở hữu là `edit`, còn lại theo grant. */
export function effectiveAccess(
  user: AuthUser,
  project: { ownerId: string },
  grant?: AccessLevel | null,
): AccessLevel | null {
  if (user.role === 'admin' || project.ownerId === user.id) return 'edit';
  // Grant sửa cũ phải hạ về xem khi tài khoản không còn là staff.
  if (user.role === 'user' && grant === 'edit') return 'view';
  return grant ?? null;
}

export function hasProjectAccess(
  user: AuthUser,
  project: { ownerId: string },
  level: AccessLevel,
  grant?: AccessLevel | null,
): boolean {
  const own = effectiveAccess(user, project, grant);
  return own !== null && LEVEL_RANK[own] >= LEVEL_RANK[level];
}

export type GrantDenial =
  | 'granter-is-user'
  | 'role-not-lower'
  | 'level-above-own'
  | 'edit-needs-staff'
  | 'target-is-owner';

/**
 * Quy tắc cấp quyền (spec 4.1): chỉ cấp cho role thấp hơn mình, không cấp mức cao hơn mức mình có,
 * `user` không cấp cho ai, mức `edit` chỉ dành cho staff trở lên. Trả `null` khi được phép.
 */
export function canGrant(
  granter: AuthUser,
  granterAccess: AccessLevel | null,
  target: { id: string; role: Role },
  level: AccessLevel,
  project: { ownerId: string },
): GrantDenial | null {
  if (granter.role === 'user') return 'granter-is-user';
  if (roleRank(granter.role) <= roleRank(target.role)) return 'role-not-lower';
  if (granterAccess === null || LEVEL_RANK[level] > LEVEL_RANK[granterAccess])
    return 'level-above-own';
  if (level === 'edit' && target.role === 'user') return 'edit-needs-staff';
  if (target.id === project.ownerId) return 'target-is-owner';
  return null;
}

export const GRANT_DENIAL_MESSAGES: Record<GrantDenial, string> = {
  'granter-is-user': 'Tài khoản user không được cấp quyền cho ai',
  'role-not-lower': 'Chỉ được cấp quyền cho role thấp hơn mình',
  'level-above-own': 'Không thể cấp mức quyền cao hơn mức mình đang có',
  'edit-needs-staff': 'Mức edit chỉ dành cho staff trở lên',
  'target-is-owner': 'Chủ project đã có toàn quyền',
};
