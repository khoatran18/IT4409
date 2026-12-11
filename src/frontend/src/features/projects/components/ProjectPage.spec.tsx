// @vitest-environment jsdom
import { schoolAdminSample } from '@codeflow/schema'
import { act } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addEntity, updateProject, useSchemaStore } from '../../../core/schema-store'
import { click, flush, mount, setValue, unmountAll } from '../../../shared/testing/dom'
import { useAuthStore } from '../../auth'
import { projectsApi, type ProjectDetail } from '../api'
import { sharingApi } from '../../sharing/api'
import { codeApi } from '../../code/api'
import { workspacesApi } from '../../workspaces'
import { useProjectSession } from '../store'
import { ProjectPage } from './ProjectPage'
import { ProjectsPage } from './ProjectsPage'

const detail = (over: Partial<ProjectDetail> = {}): ProjectDetail => ({
  id: 'p1',
  name: 'school-admin',
  version: 1,
  ownerId: 'u1',
  workspaceId: null,
  access: 'edit',
  createdAt: '',
  updatedAt: '',
  schema: structuredClone(schoolAdminSample),
  ...over,
})

async function openProject(path = '/projects/p1') {
  const router = createMemoryRouter(
    [
      { path: '/projects', element: <ProjectsPage /> },
      { path: '/projects/:id/:tab?', element: <ProjectPage /> },
    ],
    { initialEntries: [path] },
  )
  const root = await mount(<RouterProvider router={router} />)
  await flush()
  return { root, router }
}

const button = (root: HTMLElement, text: string) => [...root.querySelectorAll('button')].find((b) => b.textContent === text)!

describe('ProjectPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(projectsApi, 'get').mockResolvedValue(detail())
  })
  afterEach(unmountAll)

  it('có 7 tab Data | Roles | Design | Giao diện | Bảo mật | Xem code | Generate, mặc định Data', async () => {
    const { root, router } = await openProject()
    expect([...root.querySelectorAll('.project-page__tabs a')].map((a) => a.textContent)).toEqual(['Data', 'Roles', 'Design', 'Giao diện', 'Bảo mật', 'Xem code', 'Generate'])
    expect(root.querySelector('.data-tab')).not.toBeNull()

    await click(root.querySelectorAll<HTMLElement>('.project-page__tabs a')[1])
    expect(router.state.location.pathname).toBe('/projects/p1/roles')
    expect(root.querySelector('.roles-tab')).not.toBeNull()

    await click(root.querySelectorAll<HTMLElement>('.project-page__tabs a')[2])
    expect(router.state.location.pathname).toBe('/projects/p1/design')
    expect(root.querySelector('.editor')).not.toBeNull()

    await click(root.querySelectorAll<HTMLElement>('.project-page__tabs a')[3])
    expect(router.state.location.pathname).toBe('/projects/p1/theme')
    expect(root.querySelector('.theme-tab')).not.toBeNull()

    await click(root.querySelectorAll<HTMLElement>('.project-page__tabs a')[4])
    expect(router.state.location.pathname).toBe('/projects/p1/security')
    expect(root.querySelector('.security-tab')).not.toBeNull()

    vi.spyOn(codeApi, 'files').mockResolvedValue([{ path: 'README.md', content: '# app' }])
    await click(root.querySelectorAll<HTMLElement>('.project-page__tabs a')[5])
    await flush()
    expect(router.state.location.pathname).toBe('/projects/p1/code')
    expect(root.querySelector('.code-tab')).not.toBeNull()

    await click(root.querySelectorAll<HTMLElement>('.project-page__tabs a')[6])
    expect(root.querySelector('.generate-tab')).not.toBeNull()
  })

  it('quyền view: báo chỉ xem, không có tab Generate, Lưu và Chia sẻ bị ẩn hoặc tắt', async () => {
    vi.spyOn(projectsApi, 'get').mockResolvedValue(detail({ access: 'view' }))
    useAuthStore.setState({ user: { id: 'u2', email: 's@x.com', role: 'staff' } })
    const { root } = await openProject()
    expect(root.textContent).toContain('chỉ có quyền xem')
    expect([...root.querySelectorAll('.project-page__tabs a')].map((a) => a.textContent)).not.toContain('Generate')
    expect(button(root, 'Lưu').disabled).toBe(true)
    expect(root.textContent).not.toContain('Chia sẻ')
  })

  it('nút Chia sẻ mở hộp thoại cấp quyền, cấp và thu hồi gọi API', async () => {
    useAuthStore.setState({ user: { id: 'u1', email: 'o@x.com', role: 'staff' } })
    const grants = [{ userId: 'u3', email: 'v@x.com', role: 'user' as const, level: 'view' as const, grantedBy: 'u1', createdAt: '' }]
    vi.spyOn(sharingApi, 'list').mockResolvedValue(grants)
    vi.spyOn(sharingApi, 'audit').mockResolvedValue([
      { id: 'a1', action: 'grant.create', actorId: 'u1', targetUserId: 'u3', detail: { level: 'view', targetEmail: 'v@x.com' }, createdAt: '2026-10-24T00:00:00Z' },
    ])
    const grant = vi.spyOn(sharingApi, 'grant').mockResolvedValue()
    const revoke = vi.spyOn(sharingApi, 'revoke').mockResolvedValue()
    const { root } = await openProject()
    await click(button(root, 'Chia sẻ'))
    await flush()
    expect(root.querySelector('.share-dialog')?.textContent).toContain('v@x.com (user)')
    expect(root.querySelector('.share-dialog__audit')?.textContent).toContain('cấp view cho v@x.com')

    await setValue(root.querySelector<HTMLInputElement>('input[name="shareEmail"]')!, ' w@x.com ')
    await click(button(root, 'Cấp quyền'))
    await flush()
    expect(grant).toHaveBeenCalledWith('p1', 'w@x.com', 'view')

    await click(button(root, 'Thu hồi v@x.com'))
    await flush()
    expect(revoke).toHaveBeenCalledWith('p1', 'u3')
  })

  it('hộp thoại hiện lỗi 403 từ canGrant', async () => {
    useAuthStore.setState({ user: { id: 'u1', email: 'o@x.com', role: 'staff' } })
    vi.spyOn(sharingApi, 'list').mockResolvedValue([])
    vi.spyOn(sharingApi, 'audit').mockResolvedValue([])
    vi.spyOn(sharingApi, 'grant').mockRejectedValue(
      Object.assign(new Error('403'), {
        isAxiosError: true,
        response: { status: 403, data: { error: { code: 'FORBIDDEN', message: 'Chỉ được cấp quyền cho role thấp hơn mình' } } },
      }),
    )
    const { root } = await openProject()
    await click(button(root, 'Chia sẻ'))
    await flush()
    await setValue(root.querySelector<HTMLInputElement>('input[name="shareEmail"]')!, 'peer@x.com')
    await click(button(root, 'Cấp quyền'))
    await flush()
    expect(root.querySelector('.share-dialog [role="alert"]')?.textContent).toBe('Chỉ được cấp quyền cho role thấp hơn mình')
  })

  it('sửa thì hiện "Chưa lưu", Lưu gửi PUT rồi tắt cảnh báo', async () => {
    const save = vi.spyOn(projectsApi, 'save').mockResolvedValue(detail({ version: 2 }))
    const { root } = await openProject()
    expect(root.textContent).not.toContain('Chưa lưu')
    expect(button(root, 'Lưu').disabled).toBe(true)

    await act(async () => updateProject((p) => addEntity(p, 'Book').project))
    expect(root.textContent).toContain('Chưa lưu')
    await click(button(root, 'Lưu'))
    await flush()
    expect(save).toHaveBeenCalledWith('p1', useSchemaStore.getState().project, 1)
    expect(root.textContent).not.toContain('Chưa lưu')
  })

  it('409 báo dự án đã bị thay đổi và Tải lại nạp bản server', async () => {
    vi.spyOn(projectsApi, 'save').mockRejectedValue(
      Object.assign(new Error('409'), { isAxiosError: true, response: { status: 409, data: { error: { code: 'CONFLICT', message: 'x' } } } }),
    )
    const { root } = await openProject()
    await act(async () => updateProject((p) => addEntity(p, 'Book').project))
    await click(button(root, 'Lưu'))
    await flush()
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Dự án đã bị thay đổi ở nơi khác, hãy tải lại')

    await click(button(root, 'Tải lại'))
    await flush()
    expect(root.querySelector('[role="alert"]')).toBeNull()
    expect(useSchemaStore.getState().project.entities.map((e) => e.name)).toEqual(['Student'])
  })

  it('cảnh báo beforeunload khi có thay đổi chưa lưu', async () => {
    const { root } = await openProject()
    const event = () => new Event('beforeunload', { cancelable: true })
    const clean = event()
    window.dispatchEvent(clean)
    expect(clean.defaultPrevented).toBe(false)

    await act(async () => updateProject((p) => addEntity(p, 'Book').project))
    const dirty = event()
    window.dispatchEvent(dirty)
    expect(dirty.defaultPrevented).toBe(true)
    expect(root.textContent).toContain('Chưa lưu')
  })

  it('rời sang trang khác khi chưa lưu thì hỏi xác nhận', async () => {
    const { router } = await openProject()
    await act(async () => updateProject((p) => addEntity(p, 'Book').project))
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await act(async () => router.navigate('/projects'))
    expect(confirm).toHaveBeenCalled()
    expect(router.state.location.pathname).toBe('/projects/p1')

    confirm.mockReturnValue(true)
    await act(async () => router.navigate('/projects'))
    await flush()
    expect(router.state.location.pathname).toBe('/projects')
  })

  it('tải lỗi hiện thông báo', async () => {
    vi.spyOn(projectsApi, 'get').mockRejectedValue(
      Object.assign(new Error('404'), { isAxiosError: true, response: { status: 404, data: { error: { code: 'NOT_FOUND', message: 'Không tìm thấy project' } } } }),
    )
    const { root } = await openProject()
    expect(root.querySelector('[role="alert"]')?.textContent).toBe('Không tìm thấy project')
    expect(useProjectSession.getState().status).toBe('failed')
  })
})

describe('ProjectsPage', () => {
  afterEach(unmountAll)

  beforeEach(() => {
    vi.restoreAllMocks()
    useAuthStore.setState({ user: { id: 'u1', email: 'o@x.com', role: 'staff' } })
    vi.spyOn(workspacesApi, 'list').mockResolvedValue([
      { id: 'w1', name: 'Nhóm A', createdBy: 'u0', createdAt: '', _count: { members: 2, projects: 1 } },
    ])
  })

  it('role user không thấy form tạo project', async () => {
    useAuthStore.setState({ user: { id: 'u9', email: 'u@x.com', role: 'user' } })
    vi.spyOn(projectsApi, 'list').mockResolvedValue({ data: [], meta: { page: 1, pageSize: 50, total: 0 } })
    const { root } = await openProject('/projects')
    expect(root.querySelector('input[name="name"]')).toBeNull()
  })

  it('chọn workspace khi tạo, lọc danh sách theo workspace và hiện quyền chỉ xem', async () => {
    const list = vi.spyOn(projectsApi, 'list').mockResolvedValue({
      data: [{ ...detail({ id: 'p2', name: 'Chia sẻ', workspaceId: 'w1', access: 'view' }), schema: undefined } as never],
      meta: { page: 1, pageSize: 50, total: 1 },
    })
    const create = vi.spyOn(projectsApi, 'create').mockResolvedValue(detail({ id: 'n1' }))
    vi.spyOn(projectsApi, 'get').mockResolvedValue(detail({ id: 'n1' }))
    const { root } = await openProject('/projects')
    expect(root.textContent).toContain('workspace Nhóm A')
    expect(root.textContent).toContain('chỉ xem')

    const selects = root.querySelectorAll<HTMLSelectElement>('select')
    await setValue(selects[1], 'w1')
    expect(list).toHaveBeenLastCalledWith(1, 50, 'w1')

    await setValue(root.querySelector<HTMLInputElement>('input[name="name"]')!, 'Mới')
    await setValue(selects[0], 'w1')
    await click(button(root, 'Tạo project'))
    await flush()
    expect(create).toHaveBeenCalledWith('Mới', 'w1')
  })

  it('tạo project mới rồi chuyển sang màn hình project', async () => {
    vi.spyOn(projectsApi, 'list').mockResolvedValue({ data: [], meta: { page: 1, pageSize: 50, total: 0 } })
    const create = vi.spyOn(projectsApi, 'create').mockResolvedValue(detail({ id: 'new-id' }))
    vi.spyOn(projectsApi, 'get').mockResolvedValue(detail({ id: 'new-id' }))
    const { root, router } = await openProject('/projects')
    expect(root.textContent).toContain('Chưa có project nào')

    await click(button(root, 'Tạo project'))
    expect(root.querySelector('[role="alert"]')?.textContent).toBe('Nhập tên project')
    expect(create).not.toHaveBeenCalled()

    await setValue(root.querySelector<HTMLInputElement>('input[name="name"]')!, '  Shop  ')
    await click(button(root, 'Tạo project'))
    await flush()
    expect(create).toHaveBeenCalledWith('Shop', undefined)
    expect(router.state.location.pathname).toBe('/projects/new-id')
  })
})
