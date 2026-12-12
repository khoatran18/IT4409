// [CodeFlow · frontend Studio]
// Gọi API cấp quyền và nhật ký chia sẻ.

import { api } from '../../shared/api'
import type { Role } from '../auth'

export type AccessLevel = 'view' | 'edit'

export interface Grant {
  userId: string
  email: string
  role: Role
  level: AccessLevel
  grantedBy: string
  createdAt: string
}

export interface AuditEntry {
  id: string
  action: 'grant.create' | 'grant.update' | 'grant.revoke'
  actorId: string
  targetUserId: string | null
  detail: { level?: AccessLevel; previousLevel?: AccessLevel | null; targetEmail?: string } | null
  createdAt: string
}

export const sharingApi = {
  async list(projectId: string) {
    const res = await api.get<{ data: Grant[] }>(`/projects/${projectId}/grants`)
    return res.data.data
  },
  async grant(projectId: string, email: string, level: AccessLevel) {
    await api.post(`/projects/${projectId}/grants`, { email, level })
  },
  async revoke(projectId: string, userId: string) {
    await api.delete(`/projects/${projectId}/grants/${userId}`)
  },
  async audit(projectId: string) {
    const res = await api.get<{ data: AuditEntry[] }>(`/projects/${projectId}/audit`)
    return res.data.data
  },
}
