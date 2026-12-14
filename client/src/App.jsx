import { Route, Routes } from 'react-router-dom';
import { HomeRedirect, RequireAuth, RequireRole } from './auth/guards.jsx';
import Layout from './components/Layout.jsx';
import AdminCategoriesPage from './pages/admin/AdminCategoriesPage.jsx';
import AdminDashboardPage from './pages/admin/AdminDashboardPage.jsx';
import AdminDeletedTicketsPage from './pages/admin/AdminDeletedTicketsPage.jsx';
import AdminEditTicketPage from './pages/admin/AdminEditTicketPage.jsx';
import TicketDetailWithAdminActions from './pages/admin/AdminTicketDetailActions.jsx';
import AdminTicketsPage from './pages/admin/AdminTicketsPage.jsx';
import AdminUsersPage from './pages/admin/AdminUsersPage.jsx';
import AssignedTicketsPage from './pages/AssignedTicketsPage.jsx';
import EditTicketPage from './pages/EditTicketPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import NewTicketPage from './pages/NewTicketPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import ReportedTicketsPage from './pages/ReportedTicketsPage.jsx';

// Routes from SPEC 7. Role guards are convenience only; the API enforces every permission.
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          <Route index element={<HomeRedirect />} />

          <Route element={<RequireRole roles={['reporter']} />}>
            <Route path="tickets/new" element={<NewTicketPage />} />
            <Route path="tickets/reported" element={<ReportedTicketsPage />} />
            <Route path="tickets/:id/edit" element={<EditTicketPage />} />
          </Route>

          <Route element={<RequireRole roles={['assignee']} />}>
            <Route path="tickets/assigned" element={<AssignedTicketsPage />} />
          </Route>

          {/* Everyone; admins also get 指派／改派、編輯、刪除 buttons. */}
          <Route path="tickets/:id" element={<TicketDetailWithAdminActions />} />

          <Route path="admin" element={<RequireRole roles={['admin']} />}>
            <Route path="dashboard" element={<AdminDashboardPage />} />
            <Route path="tickets" element={<AdminTicketsPage />} />
            <Route path="tickets/deleted" element={<AdminDeletedTicketsPage />} />
            <Route path="tickets/:id/edit" element={<AdminEditTicketPage />} />
            <Route path="users" element={<AdminUsersPage />} />
            <Route path="categories" element={<AdminCategoriesPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
