/**
 * Error with an HTTP status and the SPEC 6.4 body shape:
 *   { error: { code, message, fields? } }
 */
export class AppError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const badRequest = (code, message, fields) => new AppError(400, code, message, fields);
export const unauthorized = (code = 'UNAUTHENTICATED', message = '請先登入') => new AppError(401, code, message);
export const forbidden = () => new AppError(403, 'FORBIDDEN', '權限不足');
export const notFound = (message = '找不到資源') => new AppError(404, 'NOT_FOUND', message);
export const conflict = (code, message, fields) => new AppError(409, code, message, fields);

/** Convert a failed zod safeParse into a 400 with per-field messages. */
export function validationError(zodError) {
  const fields = {};
  for (const issue of zodError.issues) {
    const key = issue.path.join('.') || '_';
    if (!fields[key]) fields[key] = issue.message;
  }
  const first = Object.values(fields)[0] ?? '輸入資料有誤';
  return badRequest('VALIDATION_ERROR', first, fields);
}

/** Parse input with a zod schema; throw a 400 AppError when it fails. */
export function parseOrThrow(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) throw validationError(result.error);
  return result.data;
}
