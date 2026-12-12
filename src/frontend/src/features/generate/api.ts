// [CodeFlow · frontend Studio]
// Gọi API validate và Generate, đọc lỗi 422 có danh sách chi tiết.

import { isAxiosError } from 'axios'
import { api, getApiError, type ApiErrorBody } from '../../shared/api'
import { readErrorBody } from '../../shared/api/errors'
import { filenameFromDisposition } from '../../shared/download'

export interface Issue {
  path: string
  code?: string
  message: string
}

export interface ValidationReport {
  valid: boolean
  errors: Issue[]
  warnings: Issue[]
}

export interface AdminAccount {
  adminEmail: string
  adminPassword: string
}

/** Lỗi từ request có `responseType: 'blob'` nằm trong Blob nên cần đọc ra JSON trước. */
export async function readApiError(error: unknown): Promise<ApiErrorBody> {
  if (isAxiosError(error) && error.response?.data instanceof Blob) {
    try {
      return readErrorBody(JSON.parse(await error.response.data.text()))
    } catch {
      // không phải JSON: dùng thông báo chung bên dưới
    }
    return { code: 'UNKNOWN', message: 'Không sinh được code' }
  }
  return getApiError(error)
}

export const generateApi = {
  async validate(projectId: string) {
    const res = await api.post<{ data: ValidationReport }>(`/projects/${projectId}/validate`)
    return res.data.data
  },
  async generate(projectId: string, account: AdminAccount) {
    const res = await api.post<Blob>(`/projects/${projectId}/generate`, account, { responseType: 'blob' })
    const filename = filenameFromDisposition(res.headers['content-disposition'] as string | undefined) ?? 'app.zip'
    return { blob: res.data, filename }
  },
}
