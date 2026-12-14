// Admin dashboard (SPEC 6.3 實作補充, US7): numbers a manager needs to decide who should
// take the next ticket. Every query counts only tickets that are not soft-deleted.
import { isDeleted, notDeleted, query } from '../db.js';

export const STATUSES = ['unassigned', 'assigned', 'in_progress', 'resolved', 'closed'];
export const OPEN_STATUSES = ['unassigned', 'assigned', 'in_progress'];
const PRIORITIES = ['high', 'medium', 'low'];

const OPEN_SQL = `('${OPEN_STATUSES.join("','")}')`;

/** Turn GROUP BY rows into an object with every key present (missing ones = 0). */
export function countsByKey(rows, keys, keyField) {
  const out = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const row of rows) if (row[keyField] in out) out[row[keyField]] = Number(row.n);
  return out;
}

export async function getDashboard() {
  const [statusRows, priorityRows, categoryRows, workloadRows, recentRows, deletedRows] = await Promise.all([
    query(`SELECT status, COUNT(*) AS n FROM tickets WHERE ${notDeleted()} GROUP BY status`),
    query(
      `SELECT priority, COUNT(*) AS n FROM tickets
       WHERE ${notDeleted()} AND status IN ${OPEN_SQL} GROUP BY priority`,
    ),
    query(
      `SELECT c.id, c.name, c.is_active,
              COUNT(t.id) AS total,
              COALESCE(SUM(t.status IN ${OPEN_SQL}), 0) AS open
       FROM categories c
       LEFT JOIN tickets t ON t.category_id = c.id AND ${notDeleted('t')}
       GROUP BY c.id, c.name, c.is_active
       ORDER BY open DESC, total DESC, c.id`,
    ),
    query(
      `SELECT u.id, u.display_name, u.is_active,
              COALESCE(SUM(t.status = 'assigned'), 0) AS assigned,
              COALESCE(SUM(t.status = 'in_progress'), 0) AS in_progress,
              COALESCE(SUM(t.status = 'resolved'), 0) AS resolved
       FROM users u
       LEFT JOIN tickets t ON t.assignee_id = u.id AND ${notDeleted('t')}
       WHERE u.role = 'assignee'
       GROUP BY u.id, u.display_name, u.is_active
       ORDER BY u.id`,
    ),
    query(
      `SELECT l.id, l.ticket_id, t.title AS ticket_title, l.reason, l.created_at,
              f.display_name AS from_name, tt.display_name AS to_name
       FROM reassign_logs l
       JOIN tickets t ON t.id = l.ticket_id AND ${notDeleted('t')}
       JOIN users f ON f.id = l.from_assignee_id
       JOIN users tt ON tt.id = l.to_assignee_id
       ORDER BY l.created_at DESC, l.id DESC
       LIMIT 5`,
    ),
    query(`SELECT COUNT(*) AS n FROM tickets WHERE ${isDeleted()}`),
  ]);

  const byStatus = countsByKey(statusRows, STATUSES, 'status');
  const total = STATUSES.reduce((sum, s) => sum + byStatus[s], 0);
  const open = OPEN_STATUSES.reduce((sum, s) => sum + byStatus[s], 0);

  return {
    total,
    open,
    by_status: byStatus,
    open_by_priority: countsByKey(priorityRows, PRIORITIES, 'priority'),
    by_category: categoryRows.map((r) => ({
      id: r.id,
      name: r.name,
      is_active: Boolean(r.is_active),
      total: Number(r.total),
      open: Number(r.open),
    })),
    workload: workloadRows.map((r) => {
      const assigned = Number(r.assigned);
      const inProgress = Number(r.in_progress);
      return {
        id: r.id,
        display_name: r.display_name,
        is_active: Boolean(r.is_active),
        assigned,
        in_progress: inProgress,
        resolved: Number(r.resolved),
        open: assigned + inProgress,
      };
    }),
    recent_reassigns: recentRows.map((r) => ({
      id: r.id,
      ticket: { id: r.ticket_id, title: r.ticket_title },
      from: r.from_name,
      to: r.to_name,
      reason: r.reason,
      created_at: r.created_at,
    })),
    deleted_count: Number(deletedRows[0].n),
  };
}
