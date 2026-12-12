// [CodeFlow · frontend Studio]
// Khung giao diện Studio: thanh trên (Project, Workspace, Tài khoản, đăng xuất, chế độ tối).

import { Link, NavLink, Outlet, useNavigate } from 'react-router'
import { FolderKanban, Building2, LogOut, Users } from 'lucide-react'
import { useAuthStore } from '../../features/auth'
import { Button } from '../../shared/ui/Button'
import { ThemeToggle } from '../../shared/ui/ThemeToggle'
import './AppLayout.css'

export function AppLayout() {
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const navigate = useNavigate()

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  return (
    <div className="app-layout">
      <header className="app-layout__header">
        <Link to="/" className="app-layout__brand">
          <span className="app-layout__logo" aria-hidden="true">
            CF
          </span>
          CodeFlow Studio
        </Link>
        <nav className="app-layout__nav" aria-label="Điều hướng chính">
          <NavLink to="/projects">
            <FolderKanban size={15} aria-hidden />
            Project
          </NavLink>
          <NavLink to="/workspaces">
            <Building2 size={15} aria-hidden />
            Workspace
          </NavLink>
          {user?.role === 'admin' && (
            <NavLink to="/users">
              <Users size={15} aria-hidden />
              Tài khoản
            </NavLink>
          )}
        </nav>
        <div className="app-layout__user">
          {user && <span className="app-layout__email">{user.email}</span>}
          <ThemeToggle />
          <Button variant="secondary" icon={LogOut} onClick={handleLogout}>
            Đăng xuất
          </Button>
        </div>
      </header>
      <main className="app-layout__content">
        <Outlet />
      </main>
    </div>
  )
}
