// [CodeFlow · frontend Studio]
// Phiên làm việc với một project: tải, theo dõi chưa lưu, lưu có version, báo xung đột khi nơi
// khác đã sửa.

import type { ProjectSchema } from '@codeflow/schema'
import { create } from 'zustand'
import { useSchemaStore } from '../../core/schema-store'
import { getApiError, type ApiErrorBody } from '../../shared/api'
import { validateStudioProject } from './validation'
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
  errorSchema: string | null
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

// Kết quả trả về sau khi chuyển dự án không được đổi phiên bản của dự án đang mở.
let openRevision = 0

export const useProjectSession = create<ProjectSession>((set, get) => ({
  status: 'idle',
  id: null,
  version: 0,
  access: 'edit',
  savedJson: '',
  saving: false,
  error: null,
  errorSchema: null,
  conflict: false,

  async open(id) {
    const revision = ++openRevision
    set({ status: 'loading', saving: false, error: null, errorSchema: null, conflict: false })
    try {
      const detail = await projectsApi.get(id)
      if (revision === openRevision) set({ ...adopt(detail), status: 'ready' })
    } catch (err) {
      if (revision === openRevision) set({ status: 'failed', error: getApiError(err) })
    }
  },

  async save() {
    const { id, version, status, saving, access, error, errorSchema } = get()
    if (!id || status !== 'ready' || saving || access === 'view') return false
    const revision = openRevision
    const schema = useSchemaStore.getState().project
    const schemaJson = JSON.stringify(schema)
    if (validateStudioProject(schema).length ||
        (error?.code === 'VALIDATION_ERROR' && error.details?.length && errorSchema === schemaJson)) return false
    set({ saving: true, error: null, errorSchema: null, conflict: false })
    try {
      const saved = await projectsApi.save(id, schema, version)
      // Giữ schema người dùng đang sửa; chỉ cập nhật mốc "đã lưu"
      if (revision === openRevision) set({ version: saved.version, savedJson: schemaJson, saving: false })
      return true
    } catch (err) {
      if (revision === openRevision) {
        const error = getApiError(err)
        set({ saving: false, error, errorSchema: schemaJson, conflict: error.code === 'CONFLICT' })
      }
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
