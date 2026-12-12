import { createEmptyProject, schoolAdminSample } from '@codeflow/schema'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addEntity, updateProject, useSchemaStore } from '../../core/schema-store'
import { projectsApi, type ProjectDetail } from './api'
import { useProjectSession, withDefaultPage } from './store'

const detail = (over: Partial<ProjectDetail> = {}): ProjectDetail => ({
  id: 'p1',
  name: 'school-admin',
  version: 3,
  ownerId: 'u1',
  workspaceId: null,
  access: 'edit',
  createdAt: '',
  updatedAt: '',
  schema: structuredClone(schoolAdminSample),
  ...over,
})

function conflict() {
  return Object.assign(new Error('409'), {
    isAxiosError: true,
    response: { status: 409, data: { error: { code: 'CONFLICT', message: 'x' } } },
  })
}

describe('useProjectSession', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    useProjectSession.setState({ status: 'idle', id: null, version: 0, savedJson: '', saving: false, error: null, conflict: false })
  })

  it('open nạp schema vào schema-store và ghi nhớ version', async () => {
    vi.spyOn(projectsApi, 'get').mockResolvedValue(detail())
    await useProjectSession.getState().open('p1')
    expect(useProjectSession.getState()).toMatchObject({ status: 'ready', id: 'p1', version: 3 })
    expect(useSchemaStore.getState().project.meta.name).toBe('school-admin')
  })

  it('project chưa có trang được thêm trang mặc định cho editor', () => {
    expect(withDefaultPage(createEmptyProject('t')).pages).toHaveLength(1)
    expect(withDefaultPage(schoolAdminSample)).toBe(schoolAdminSample)
  })

  it('save gửi schema và version hiện tại, cập nhật version', async () => {
    vi.spyOn(projectsApi, 'get').mockResolvedValue(detail())
    const save = vi.spyOn(projectsApi, 'save').mockResolvedValue(detail({ version: 4 }))
    await useProjectSession.getState().open('p1')
    updateProject((p) => addEntity(p, 'Book').project)
    expect(await useProjectSession.getState().save()).toBe(true)
    expect(save).toHaveBeenCalledWith('p1', useSchemaStore.getState().project, 3)
    expect(useProjectSession.getState().version).toBe(4)
    expect(useProjectSession.getState().savedJson).toBe(JSON.stringify(useSchemaStore.getState().project))
  })

  it('kết quả lưu đến muộn không đổi phiên bản của dự án đang mở', async () => {
    vi.spyOn(projectsApi, 'get').mockResolvedValueOnce(detail()).mockResolvedValueOnce(detail({
      id: 'p2', version: 8, schema: createEmptyProject('Dự án khác'),
    }))
    let finishSave!: (value: ProjectDetail) => void
    const pending = new Promise<ProjectDetail>((resolve) => { finishSave = resolve })
    vi.spyOn(projectsApi, 'save').mockReturnValue(pending)
    await useProjectSession.getState().open('p1')
    const save = useProjectSession.getState().save()
    await useProjectSession.getState().open('p2')
    finishSave(detail({ version: 4 }))
    expect(await save).toBe(true)
    expect(useProjectSession.getState()).toMatchObject({ id: 'p2', version: 8, saving: false })
    expect(useSchemaStore.getState().project.meta.name).toBe('Dự án khác')
  })

  it('409 đặt cờ conflict, không đổi version và giữ nguyên chỉnh sửa', async () => {
    vi.spyOn(projectsApi, 'get').mockResolvedValue(detail())
    vi.spyOn(projectsApi, 'save').mockRejectedValue(conflict())
    await useProjectSession.getState().open('p1')
    updateProject((p) => addEntity(p, 'Book').project)
    expect(await useProjectSession.getState().save()).toBe(false)
    const state = useProjectSession.getState()
    expect(state).toMatchObject({ conflict: true, version: 3, saving: false })
    expect(useSchemaStore.getState().project.entities.map((e) => e.name)).toContain('Book')
  })

  it('open lỗi đặt status failed', async () => {
    vi.spyOn(projectsApi, 'get').mockRejectedValue(new Error('x'))
    await useProjectSession.getState().open('p1')
    expect(useProjectSession.getState().status).toBe('failed')
  })
})
