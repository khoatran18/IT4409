// [CodeFlow · frontend Studio]
// Gọi API workspace và thành viên.

import { api } from '../../shared/api'
import type { Role } from '../auth'

export interface Workspace {
  id: string
  name: string
  createdBy: string
  createdAt: string
  _count: { members: number; projects: number }
}

export interface Member {
  userId: string
  email: string
  role: Role
  createdAt: string
}

export const workspacesApi = {
  async list() {
    const res = await api.get<{ data: Workspace[] }>('/workspaces')
    return res.data.data
  },
  async create(name: string) {
    const res = await api.post<{ data: Workspace }>('/workspaces', { name })
    return res.data.data
  },
  async members(id: string) {
    const res = await api.get<{ data: Member[] }>(`/workspaces/${id}/members`)
    return res.data.data
  },
  async addMember(id: string, email: string, role?: Role) {
    const res = await api.post<{ data: Member }>(`/workspaces/${id}/members`, { email, role })
    return res.data.data
  },
  async removeMember(id: string, userId: string) {
    await api.delete(`/workspaces/${id}/members/${userId}`)
  },
}
