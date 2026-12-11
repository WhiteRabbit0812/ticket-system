import { Router } from 'express';
import { z } from 'zod';
import { query } from '../../db.js';
import { conflict, notFound, parseOrThrow } from '../../errors.js';
import { parseRouteId } from '../../validation.js';

// Category management (US6, T6.1). Tickets store category_id, so a rename shows up on
// every existing ticket automatically (AC6.2). Mounted under /api/admin.
const router = Router();

const nameField = z.string({ error: '請輸入分類名稱' }).trim().min(1, '請輸入分類名稱').max(50, '分類名稱最多 50 字');
const createSchema = z.object({ name: nameField });
const updateSchema = z
  .object({ name: nameField.optional(), is_active: z.boolean({ error: 'is_active 必須是 true 或 false' }).optional() })
  .strict();

const COLUMNS = 'id, name, is_active, created_at, updated_at';
const toPublic = (row) => ({ ...row, is_active: Boolean(row.is_active) });

async function getCategory(id) {
  const rows = await query(`SELECT ${COLUMNS} FROM categories WHERE id = ?`, [id]);
  if (!rows[0]) throw notFound('找不到這個分類');
  return toPublic(rows[0]);
}

function rethrowDuplicate(err) {
  if (err.code === 'ER_DUP_ENTRY') throw conflict('NAME_TAKEN', '名稱已存在', { name: '名稱已存在' });
  throw err;
}

// GET /api/admin/categories — all, including disabled ones
router.get('/', async (req, res) => {
  const rows = await query(`SELECT ${COLUMNS} FROM categories ORDER BY id`);
  res.json(rows.map(toPublic));
});

// POST /api/admin/categories
router.post('/', async (req, res) => {
  const { name } = parseOrThrow(createSchema, req.body ?? {});
  try {
    const result = await query('INSERT INTO categories (name) VALUES (?)', [name]);
    res.status(201).json(await getCategory(result.insertId));
  } catch (err) {
    rethrowDuplicate(err);
  }
});

// PATCH /api/admin/categories/:id — rename and/or enable/disable
router.patch('/:id', async (req, res) => {
  const id = parseRouteId(req.params.id, '找不到這個分類');
  const changes = parseOrThrow(updateSchema, req.body ?? {});
  await getCategory(id);
  const sets = [];
  const params = [];
  if (changes.name !== undefined) {
    sets.push('name = ?');
    params.push(changes.name);
  }
  if (changes.is_active !== undefined) {
    sets.push('is_active = ?');
    params.push(changes.is_active ? 1 : 0);
  }
  if (sets.length) {
    try {
      await query(`UPDATE categories SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    } catch (err) {
      rethrowDuplicate(err);
    }
  }
  res.json(await getCategory(id));
});

export default router;
