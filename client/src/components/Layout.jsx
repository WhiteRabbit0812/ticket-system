import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { ROLE_LABELS } from '../labels.js';

// Menu per role (SPEC 7). Non-admins never see 「管理」.
const MENUS = {
  reporter: [
    { to: '/tickets/reported', label: '我建立的工單' },
    { to: '/tickets/new', label: '建立工單' },
  ],
  assignee: [{ to: '/tickets/assigned', label: '指派給我的工單' }],
  admin: [],
};

const ADMIN_MENU = [
  { to: '/admin/dashboard', label: '儀表板' },
  { to: '/admin/tickets', label: '工單管理', end: true },
  { to: '/admin/tickets/deleted', label: '已刪除工單' },
  { to: '/admin/users', label: '帳號管理' },
  { to: '/admin/categories', label: '分類管理' },
];

export default function Layout() {
  const { user, logout } = useAuth();

  return (
    <div className="app">
      <header className="navbar">
        <span className="brand">輕型工單系統</span>
        <nav aria-label="主選單" className="nav-links">
          {(MENUS[user.role] ?? []).map((item) => (
            <NavLink key={item.to} to={item.to} end>
              {item.label}
            </NavLink>
          ))}
          {user.role === 'admin' && (
            <div className="nav-group" role="group" aria-label="管理">
              <span className="nav-group-label">管理</span>
              {ADMIN_MENU.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end}>
                  {item.label}
                </NavLink>
              ))}
            </div>
          )}
        </nav>
        <div className="nav-user">
          <span>
            {user.display_name}（{ROLE_LABELS[user.role]}）
          </span>
          <button type="button" className="btn btn-secondary" onClick={logout}>
            登出
          </button>
        </div>
      </header>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
