import { Route, Routes } from 'react-router-dom';
import { HomeRedirect, RequireAuth, RequireRole } from './auth/guards.jsx';
import Layout from './components/Layout.jsx';
import LoginPage from './pages/LoginPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import PlaceholderPage from './pages/PlaceholderPage.jsx';

// Routes from SPEC 7. Pages marked PlaceholderPage are built in later stages.
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          <Route index element={<HomeRedirect />} />

          <Route element={<RequireRole roles={['reporter']} />}>
            <Route path="tickets/new" element={<PlaceholderPage title="建立工單" stage="階段 1" />} />
            <Route path="tickets/reported" element={<PlaceholderPage title="我建立的工單" stage="階段 1" />} />
            <Route path="tickets/:id/edit" element={<PlaceholderPage title="編輯工單" stage="階段 1" />} />
          </Route>

          <Route element={<RequireRole roles={['assignee']} />}>
            <Route path="tickets/assigned" element={<PlaceholderPage title="指派給我的工單" stage="階段 1" />} />
          </Route>

          <Route path="tickets/:id" element={<PlaceholderPage title="工單詳情" stage="階段 1" />} />

          <Route path="admin" element={<RequireRole roles={['admin']} />}>
            <Route path="tickets" element={<PlaceholderPage title="工單管理" stage="階段 2" />} />
            <Route path="tickets/:id/edit" element={<PlaceholderPage title="編輯工單（管理者）" stage="階段 2" />} />
            <Route path="users" element={<PlaceholderPage title="帳號管理" stage="階段 2" />} />
            <Route path="categories" element={<PlaceholderPage title="分類管理" stage="階段 2" />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
