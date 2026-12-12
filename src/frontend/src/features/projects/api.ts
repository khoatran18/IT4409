// [CodeFlow · frontend Studio]
// Gọi API project: danh sách, tạo, đọc, lưu Project Schema, xóa.

import type { ProjectSchema } from '@codeflow/schema'
import { api } from '../../shared/api'

export interface ProjectSummary {
  id: string
  name: string
  version: number
  ownerId: string
  workspaceId: string | null
  /** Quyền của người đang xem: chủ project và admin luôn là edit */
  access: 'view' | 'edit'
  createdAt: string
  updatedAt: string
}

export interface ProjectDetail extends ProjectSummary {
  schema: ProjectSchema
}

export interface ProjectList {
  data: ProjectSummary[]
  meta: { page: number; pageSize: number; total: number }
}

export const projectsApi = {
  async list(page = 1, pageSize = 50, workspaceId?: string) {
    const res = await api.get<ProjectList>('/projects', { params: { page, pageSize, workspaceId } })
    return res.data
  },
  async create(name: string, workspaceId?: string) {
    const res = await api.post<{ data: ProjectDetail }>('/projects', { name, workspaceId })
    return res.data.data
  },
  async get(id: string) {
    const res = await api.get<{ data: ProjectDetail }>(`/projects/${encodeURIComponent(id)}`)
    return res.data.data
  },
  async save(id: string, schema: ProjectSchema, version: number) {
    const res = await api.put<{ data: ProjectDetail }>(`/projects/${encodeURIComponent(id)}`, { schema, version })
    return res.data.data
  },
}
