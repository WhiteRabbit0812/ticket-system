import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, clearToken, getToken, setApiHandlers, setToken } from '../api/client.js';

const AuthContext = createContext(null);
const LOGIN_MESSAGE_KEY = 'ticket-system.loginMessage';

/** Message to show once on the login page (e.g. 「帳號已停用」 after a 401). */
export function takeLoginMessage() {
  const message = sessionStorage.getItem(LOGIN_MESSAGE_KEY);
  sessionStorage.removeItem(LOGIN_MESSAGE_KEY);
  return message;
}

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()));

  // Any 401 from the API: drop the session and go to /login with the reason (SPEC 7, T5.3).
  useEffect(() => {
    setApiHandlers({
      onUnauthorized: (message) => {
        setUser(null);
        sessionStorage.setItem(LOGIN_MESSAGE_KEY, message || '請先登入');
        navigate('/login', { replace: true });
      },
    });
  }, [navigate]);

  // Restore the session from a stored token.
  useEffect(() => {
    if (!getToken()) return;
    let cancelled = false;
    api
      .get('/auth/me')
      .then((data) => !cancelled && setUser(data.user))
      .catch(() => !cancelled && setUser(null))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (username, password) => {
    const data = await api.post('/auth/login', { username, password });
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(() => {
    clearToken();
    setUser(null);
    navigate('/login', { replace: true });
  }, [navigate]);

  const value = useMemo(() => ({ user, loading, login, logout }), [user, loading, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
