import { notDeleted, pool } from '../db.js';
import { badRequest } from '../errors.js';

/** The user must be an active `assignee` (SPEC 5.1, 5.2 step 3). */
export async function assertActiveAssignee(assigneeId, conn = pool) {
  const [rows] = await conn.execute(
    "SELECT id FROM users WHERE id = ? AND role = 'assignee' AND is_active = 1",
    [assigneeId],
  );
  if (!rows[0]) {
    throw badRequest('INVALID_ASSIGNEE', '指定的人不是可用的處理者', { assignee_id: '指定的人不是可用的處理者' });
  }
}

/** The category must exist; with { activeOnly } it must also be enabled. */
export async function assertCategory(categoryId, { activeOnly = false, conn = pool } = {}) {
  const [rows] = await conn.execute('SELECT id, is_active FROM categories WHERE id = ?', [categoryId]);
  if (!rows[0] || (activeOnly && !rows[0].is_active)) {
    throw badRequest('INVALID_CATEGORY', '請選擇有效的分類', { category_id: '請選擇有效的分類' });
  }
}

/** GET /api/categories — enabled categories only (SPEC 6.1, T6.3). */
export async function listActiveCategories() {
  const [rows] = await pool.execute('SELECT id, name FROM categories WHERE is_active = 1 ORDER BY id');
  return rows;
}

/**
 * GET /api/assignees — enabled assignees with their open ticket count (SPEC 6.1):
 * only `assigned` / `in_progress`, not deleted.
 */
export async function listActiveAssignees() {
  const [rows] = await pool.execute(
    `SELECT u.id, u.display_name,
            (SELECT COUNT(*) FROM tickets t
              WHERE t.assignee_id = u.id AND t.status IN ('assigned', 'in_progress') AND ${notDeleted('t')}
            ) AS open_ticket_count
     FROM users u
     WHERE u.role = 'assignee' AND u.is_active = 1
     ORDER BY u.id`,
  );
  return rows.map((r) => ({ ...r, open_ticket_count: Number(r.open_ticket_count) }));
}
