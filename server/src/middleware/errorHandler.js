import { AppError } from '../errors.js';

/** 404 for any /api route that does not exist. */
export function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: '找不到資源' } });
}

/**
 * Central error handler (SPEC 6.4). Never leaks stack traces or SQL to the client.
 * Logs every 403 with time, user id, method and path (SPEC 6.4 補充規則, OWASP A01).
 */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  let status = 500;
  let body = { code: 'INTERNAL_ERROR', message: '系統發生錯誤' };

  if (err instanceof AppError) {
    status = err.status;
    body = { code: err.code, message: err.message };
    if (err.fields) body.fields = err.fields;
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    body = { code: 'INVALID_JSON', message: '請求格式錯誤' };
  } else if (err?.type === 'entity.too.large') {
    status = 413;
    body = { code: 'PAYLOAD_TOO_LARGE', message: '資料太大' };
  }

  if (status === 403) {
    console.warn(
      `[403] ${new Date().toISOString()} user=${req.user?.id ?? 'anonymous'} ${req.method} ${req.originalUrl}`,
    );
  }
  if (status >= 500) {
    console.error(`[500] ${req.method} ${req.originalUrl}`, err);
  }

  res.status(status).json({ error: body });
}
