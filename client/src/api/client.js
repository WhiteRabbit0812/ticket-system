// fetch wrapper (SPEC 7): attaches the token, parses the SPEC 6.4 error body,
// and routes 401 / 403 to app-level handlers.

const TOKEN_KEY = 'ticket-system.token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

export class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields ?? {};
  }
}

// Set by AuthProvider / FlashProvider once the app is mounted.
const handlers = {
  onUnauthorized: () => {},
  onForbidden: () => {},
};
export function setApiHandlers(next) {
  Object.assign(handlers, next);
}

async function request(path, { method = 'GET', body, formData, signal, raw = false } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let payload;
  if (formData) {
    payload = formData; // browser sets the multipart boundary
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: payload, signal });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK_ERROR', '無法連線到伺服器，請稍後再試');
  }

  if (res.ok && raw) return res;

  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json() : null;

  if (!res.ok) {
    const err = data?.error ?? {};
    const apiError = new ApiError(res.status, err.code ?? 'HTTP_ERROR', err.message ?? '系統發生錯誤', err.fields);
    // A failed login is a normal form error, not a session problem.
    if (res.status === 401 && path !== '/auth/login') {
      clearToken();
      handlers.onUnauthorized(apiError.message);
    } else if (res.status === 403) {
      handlers.onForbidden(apiError.message);
    }
    throw apiError;
  }
  return data;
}

export const api = {
  get: (path, opts) => request(path, { ...opts, method: 'GET' }),
  post: (path, body, opts) => request(path, { ...opts, method: 'POST', body }),
  postForm: (path, formData, opts) => request(path, { ...opts, method: 'POST', formData }),
  put: (path, body, opts) => request(path, { ...opts, method: 'PUT', body }),
  patch: (path, body, opts) => request(path, { ...opts, method: 'PATCH', body }),
  delete: (path, opts) => request(path, { ...opts, method: 'DELETE' }),
  /** Returns the raw Response (for file downloads). */
  raw: (path, opts) => request(path, { ...opts, method: 'GET', raw: true }),
};
