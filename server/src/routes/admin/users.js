import { Router } from 'express';
import { z } from 'zod';
import { parseOrThrow } from '../../errors.js';
import { createUser, listUsers, updateUser } from '../../services/userService.js';
import { parseRouteId } from '../../validation.js';

// Mounted under /api/admin (authenticate + requireRole('admin')).
const router = Router();

const ROLES = ['reporter', 'assignee', 'admin'];
const roleField = z.enum(ROLES, { error: '角色不正確' });

const displayNameField = z
  .string({ error: '請輸入顯示名稱' })
  .trim()
  .min(1, '請輸入顯示名稱')
  .max(50, '顯示名稱最多 50 字');

// 8–72 characters; bcrypt only uses the first 72 bytes, so multi-byte passwords are capped by bytes too.
const passwordField = z
  .string({ error: '請輸入密碼' })
  .min(8, '密碼至少 8 個字元')
  .max(72, '密碼最多 72 個字元')
  .refine((p) => Buffer.byteLength(p, 'utf8') <= 72, '密碼太長（最多 72 bytes）');

const createSchema = z.object({
  username: z
    .string({ error: '請輸入帳號' })
    .trim()
    .regex(/^[A-Za-z0-9_]{3,50}$/, '帳號須為 3–50 個英文字母、數字或底線'),
  display_name: displayNameField,
  password: passwordField,
  role: roleField,
});

const updateSchema = z
  .object({
    display_name: displayNameField.optional(),
    role: roleField.optional(),
    is_active: z.boolean({ error: 'is_active 必須是 true 或 false' }).optional(),
    password: passwordField.optional(),
  })
  .strict();

const listSchema = z.object({
  role: roleField.optional(),
  is_active: z.enum(['true', 'false']).optional(),
});

// GET /api/admin/users (T5.1)
router.get('/', async (req, res) => {
  const f = parseOrThrow(listSchema, req.query);
  res.json(await listUsers({ role: f.role, is_active: f.is_active === undefined ? undefined : f.is_active === 'true' }));
});

// POST /api/admin/users (T5.1)
router.post('/', async (req, res) => {
  const input = parseOrThrow(createSchema, req.body ?? {});
  res.status(201).json(await createUser(input));
});

// PATCH /api/admin/users/:id (T5.1, T5.3)
router.patch('/:id', async (req, res) => {
  const id = parseRouteId(req.params.id, '找不到這個帳號');
  const changes = parseOrThrow(updateSchema, req.body ?? {});
  res.json(await updateUser(req.user, id, changes));
});

export default router;
