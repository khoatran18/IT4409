// @vitest-environment jsdom
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { click, flush, mount, setValue, unmountAll } from '../../shared/testing/dom'
import { useAuthStore } from '../auth'
import { workspacesApi, type Workspace } from './api'
import { WorkspacesPage } from './WorkspacesPage'

const workspace: Workspace = { id: 'w1', name: 'Nhóm A', createdBy: 'a', createdAt: '', _count: { members: 2, projects: 1 } }

async function open(path = '/workspaces') {
  const router = createMemoryRouter([{ path: '/workspaces/:id?', element: <WorkspacesPage /> }], { initialEntries: [path] })
  const root = await mount(<RouterProvider router={router} />)
  await flush()
  return root
}

const button = (root: HTMLElement, text: string) => [...root.querySelectorAll('button')].find((b) => b.textContent === text)!

describe('WorkspacesPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    useAuthStore.setState({ user: { id: 'a', email: 'admin@x.com', role: 'admin' } })
    vi.spyOn(workspacesApi, 'list').mockResolvedValue([workspace])
    vi.spyOn(workspacesApi, 'members').mockResolvedValue([
      { userId: 'a', email: 'admin@x.com', role: 'admin', createdAt: '' },
      { userId: 'm1', email: 'staff@x.com', role: 'staff', createdAt: '' },
    ])
  })
  afterEach(unmountAll)

  it('liệt kê workspace với số thành viên và project', async () => {
    const root = await open()
    expect(root.textContent).toContain('Nhóm A')
    expect(root.textContent).toContain('2 thành viên, 1 project')
    expect(root.querySelector('.workspace-members')).toBeNull()
  })

  it('admin tạo workspace mới', async () => {
    const create = vi.spyOn(workspacesApi, 'create').mockResolvedValue(workspace)
    const root = await open()
    await click(button(root, 'Tạo Workspace'))
    expect(root.querySelector('[role="alert"]')?.textContent).toBe('Nhập tên Workspace')
    await setValue(root.querySelector<HTMLInputElement>('input[name="workspaceName"]')!, ' Nhóm B ')
    await click(button(root, 'Tạo Workspace'))
    await flush()
    expect(create).toHaveBeenCalledWith('Nhóm B')
  })

  it('không phải admin thì không có form tạo và không quản lý thành viên', async () => {
    useAuthStore.setState({ user: { id: 'm1', email: 'staff@x.com', role: 'staff' } })
    const root = await open('/workspaces/w1')
    expect(root.querySelector('input[name="workspaceName"]')).toBeNull()
    expect(root.querySelector('.workspace-members')?.textContent).toContain('staff@x.com')
    expect(root.querySelector('input[name="memberEmail"]')).toBeNull()
  })

  it('admin thêm và gỡ thành viên', async () => {
    const add = vi.spyOn(workspacesApi, 'addMember').mockResolvedValue({ userId: 'm2', email: 'u@x.com', role: 'user', createdAt: '' })
    const remove = vi.spyOn(workspacesApi, 'removeMember').mockResolvedValue()
    const root = await open('/workspaces/w1')
    await setValue(root.querySelector<HTMLInputElement>('input[name="memberEmail"]')!, 'u@x.com')
    await setValue(root.querySelector<HTMLSelectElement>('.workspace-add select')!, 'user')
    await click(button(root, 'Thêm thành viên'))
    await flush()
    expect(add).toHaveBeenCalledWith('w1', 'u@x.com', 'user')

    await click(button(root, 'Gỡ staff@x.com'))
    await flush()
    expect(remove).toHaveBeenCalledWith('w1', 'm1')
  })

  it('hiện lỗi từ server khi thêm thành viên', async () => {
    vi.spyOn(workspacesApi, 'addMember').mockRejectedValue(
      Object.assign(new Error('404'), {
        isAxiosError: true,
        response: { status: 404, data: { error: { code: 'NOT_FOUND', message: 'Không tìm thấy người dùng' } } },
      }),
    )
    const root = await open('/workspaces/w1')
    await setValue(root.querySelector<HTMLInputElement>('input[name="memberEmail"]')!, 'ghost@x.com')
    await click(button(root, 'Thêm thành viên'))
    await flush()
    expect(root.querySelector('.workspace-members [role="alert"]')?.textContent).toBe('Không tìm thấy người dùng')
  })
})
