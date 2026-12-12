// [CodeFlow · frontend Studio]
// Gọi API xem trước các file sẽ được sinh.

import { api } from '../../shared/api'

export interface CodeFile {
  path: string
  content: string
}

export const codeApi = {
  async files(projectId: string) {
    const res = await api.get<{ data: CodeFile[] }>(`/projects/${projectId}/code`)
    return res.data.data
  },
}
