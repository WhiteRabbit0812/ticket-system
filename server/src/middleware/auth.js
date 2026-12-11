import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { query } from '../db.js';
import { unauthorized } from '../errors.js';

export function signToken(userId) {
  return jwt.sign({ sub: String(userId) }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: config.jwtExpiresIn,
  });
}

/**
 * Require a valid Bearer token. Reads the user from the database on EVERY request so
 * a disabled account (is_active = 0) is blocked immediately, even with an unexpired
 * JWT (SPEC 5.5, T5.3, AC5.2). Sets req.user = { id, username, display_name, role }.
 */
export async function authenticate(req, res, next) {
  const header = req.get('authorization') ?? '';
  const match = /^Bearer (.+)$/i.exec(header);
  if (!match) throw unauthorized();

  let payload;
  try {
    payload = jwt.verify(match[1], config.jwtSecret, { algorithms: ['HS256'] });
  } catch (err) {
    if (err.name === 'TokenExpiredError') throw unauthorized('TOKEN_EXPIRED', '登入已過期，請重新登入');
    throw unauthorized('INVALID_TOKEN', '請先登入');
  }

  const userId = Number(payload.sub);
  if (!Number.isInteger(userId) || userId <= 0) throw unauthorized('INVALID_TOKEN', '請先登入');

  const rows = await query(
    'SELECT id, username, display_name, role, is_active FROM users WHERE id = ?',
    [userId],
  );
  const user = rows[0];
  if (!user) throw unauthorized('INVALID_TOKEN', '請先登入');
  if (!user.is_active) throw unauthorized('ACCOUNT_DISABLED', '帳號已停用');

  req.user = { id: user.id, username: user.username, display_name: user.display_name, role: user.role };
  next();
}
