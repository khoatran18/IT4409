// [CodeFlow · frontend Studio]
// Gọi API quản lý tài khoản Studio.

import { api } from '../../shared/api'
import type { Role } from '../auth'

export interface Account {
  id: string
  email: string
  role: Role
  createdAt: string
}

export const usersApi = {
  async list() {
    const res = await api.get<{ data: Account[] }>('/users')
    return res.data.data
  },
  async create(input: { email: string; password: string; role: Role }) {
    const res = await api.post<{ data: Account }>('/users', input)
    return res.data.data
  },
  async updateRole(id: string, role: Role) {
    const res = await api.patch<{ data: { id: string; email: string; role: Role } }>(`/users/${id}`, { role })
    return res.data.data
  },
}
