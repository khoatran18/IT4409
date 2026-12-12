// [CodeFlow · frontend Studio]
// Bảng route của Studio: đăng nhập, đăng ký, danh sách project, trang chỉnh project (theo tab),
// workspace, tài khoản.

import { createBrowserRouter, Navigate } from 'react-router'
import { LoginPage, ProtectedRoute, RegisterPage } from '../features/auth'
import { ProjectPage, ProjectsPage } from '../features/projects'
import { UsersPage } from '../features/users'
import { WorkspacesPage } from '../features/workspaces'
import { AppLayout } from './layout/AppLayout'

/** Thêm route mới của Studio vào `children` của AppLayout (cần đăng nhập). */
export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  {
    element: (
      <ProtectedRoute>
        <AppLayout />
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: <Navigate to="/projects" replace /> },
      { path: 'projects', element: <ProjectsPage /> },
      { path: 'projects/:id/:tab?', element: <ProjectPage /> },
      { path: 'workspaces/:id?', element: <WorkspacesPage /> },
      { path: 'users', element: <UsersPage /> },
    ],
  },
])
