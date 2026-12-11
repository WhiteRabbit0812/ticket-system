import { useEffect, useRef } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useFlash } from '../components/Flash.jsx';
import { HOME_BY_ROLE } from '../labels.js';
import { useAuth } from './AuthContext.jsx';

/** Logged-in users only; otherwise go to /login. */
export function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p className="page-loading">載入中…</p>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/**
 * Only the given roles. Others see 「權限不足」 and go back to their home page (AC1.2).
 * This is convenience only — the backend enforces every permission (SPEC 3).
 */
export function RequireRole({ roles }) {
  const { user } = useAuth();
  const allowed = user && roles.includes(user.role);
  if (!allowed) return <Forbidden />;
  return <Outlet />;
}

function Forbidden() {
  const { show } = useFlash();
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current) return;
    shown.current = true;
    show('權限不足');
  }, [show]);
  return <Navigate to="/" replace />;
}

/** `/` → the role's home page (SPEC 7). */
export function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={HOME_BY_ROLE[user.role] ?? '/login'} replace />;
}
