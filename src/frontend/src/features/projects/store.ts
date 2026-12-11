import type { ProjectSchema } from '@codeflow/schema'
import { create } from 'zustand'
import { useSchemaStore } from '../../core/schema-store'
import { getApiError, type ApiErrorBody } from '../../shared/api'
import { projectsApi, type ProjectDetail } from './api'

export const CONFLICT_MESSAGE = 'Dự án đã bị thay đổi ở nơi khác, hãy tải lại'

type Status = 'idle' | 'loading' | 'ready' | 'failed'

interface ProjectSession {
  status: Status
  id: string | null
  version: number
  access: ProjectDetail['access']
  /** JSON của schema ở lần tải/lưu gần nhất, dùng để biết có thay đổi chưa lưu */
  savedJson: string
  saving: boolean
  error: ApiErrorBody | null
  conflict: boolean
  open: (id: string) => Promise<void>
  save: () => Promise<boolean>
}

/** Editor cần ít nhất một trang để thả component; project mới tạo chưa có trang nào. */
export function withDefaultPage(schema: ProjectSchema): ProjectSchema {
  if (schema.pages.length > 0) return schema
  return { ...schema, pages: [{ id: 'p1', route: '/', title: 'Trang chủ', requireRole: [], components: [] }] }
}

function adopt(detail: ProjectDetail) {
  const schema = withDefaultPage(detail.schema)
  useSchemaStore.getState().load(schema)
  return { id: detail.id, version: detail.version, access: detail.access, savedJson: JSON.stringify(schema) }
}

export const useProjectSession = create<ProjectSession>((set, get) => ({
  status: 'idle',
  id: null,
  version: 0,
  access: 'edit',
  savedJson: '',
  saving: false,
  error: null,
  conflict: false,

  async open(id) {
    set({ status: 'loading', error: null, conflict: false })
    try {
      set({ ...adopt(await projectsApi.get(id)), status: 'ready' })
    } catch (err) {
      set({ status: 'failed', error: getApiError(err) })
    }
  },

  async save() {
    const { id, version, saving } = get()
    if (!id || saving) return false
    const schema = useSchemaStore.getState().project
    set({ saving: true, error: null, conflict: false })
    try {
      const saved = await projectsApi.save(id, schema, version)
      // Giữ schema người dùng đang sửa; chỉ cập nhật mốc "đã lưu"
      set({ version: saved.version, savedJson: JSON.stringify(schema), saving: false })
      return true
    } catch (err) {
      const error = getApiError(err)
      set({ saving: false, error, conflict: error.code === 'CONFLICT' })
      return false
    }
  },
}))

/** Có thay đổi chưa lưu so với bản trên server. */
export function useIsDirty(): boolean {
  const project = useSchemaStore((s) => s.project)
  const savedJson = useProjectSession((s) => s.savedJson)
  const ready = useProjectSession((s) => s.status === 'ready')
  return ready && JSON.stringify(project) !== savedJson
}
