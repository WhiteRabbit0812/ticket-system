import bcrypt from 'bcrypt';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { query } from '../db.js';
import { parseOrThrow, unauthorized } from '../errors.js';
import { authenticate, signToken } from '../middleware/auth.js';

const router = Router();

const loginSchema = z.object({
  username: z.string({ error: '請輸入帳號' }).trim().min(1, '請輸入帳號').max(50, '帳號或密碼錯誤'),
  password: z.string({ error: '請輸入密碼' }).min(1, '請輸入密碼').max(72, '帳號或密碼錯誤'),
});

// Compared against when the username does not exist, so response time does not reveal
// which usernames are registered.
let dummyHash;
async function getDummyHash() {
  dummyHash ??= await bcrypt.hash('dummy-password-for-timing', config.bcryptCost);
  return dummyHash;
}

/** Fields that are safe to send to clients — never password_hash (SPEC 5.5). */
export function publicUser(u) {
  return { id: u.id, username: u.username, display_name: u.display_name, role: u.role };
}

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { username, password } = parseOrThrow(loginSchema, req.body ?? {});
  const rows = await query(
    'SELECT id, username, display_name, role, is_active, password_hash FROM users WHERE username = ?',
    [username],
  );
  const user = rows[0];
  const ok = await bcrypt.compare(password, user?.password_hash ?? (await getDummyHash()));
  if (!user || !ok) throw unauthorized('INVALID_CREDENTIALS', '帳號或密碼錯誤');
  // Only reveal "disabled" after the correct password (T5.3, AC5.2).
  if (!user.is_active) throw unauthorized('ACCOUNT_DISABLED', '帳號已停用');

  res.json({ token: signToken(user.id), user: publicUser(user) });
});

// GET /api/auth/me
router.get('/me', authenticate, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

export default router;
