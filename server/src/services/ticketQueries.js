// Read side for tickets: list + detail queries shared by every role (SPEC 6.2, 6.3).
// Every query goes through notDeleted() so soft-deleted tickets never appear (SPEC 5.4, T4.3).
import { notDeleted, pool, query } from '../db.js';
import { forbidden, notFound } from '../errors.js';

const LIST_FROM = `
  FROM tickets t
  JOIN categories c ON c.id = t.category_id
  JOIN users r ON r.id = t.reporter_id
  LEFT JOIN users a ON a.id = t.assignee_id`;

const LIST_COLUMNS = `
  t.id, t.title, t.status, t.priority, t.created_at, t.updated_at,
  t.category_id, c.name AS category_name,
  t.reporter_id, r.display_name AS reporter_name,
  t.assignee_id, a.display_name AS assignee_name`;

function mapListRow(row) {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    priority: row.priority,
    category: { id: row.category_id, name: row.category_name },
    reporter: { id: row.reporter_id, display_name: row.reporter_name },
    assignee: row.assignee_id ? { id: row.assignee_id, display_name: row.assignee_name } : null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * Paged ticket list.
 * @param {{ conditions?: string[], params?: unknown[], page: number, pageSize: number }} opts
 *   conditions are SQL fragments using `?` placeholders, joined with AND, on alias `t`.
 */
export async function listTickets({ conditions = [], params = [], page, pageSize }) {
  const where = [notDeleted('t'), ...conditions].join(' AND ');
  // page / pageSize are validated integers (zod); inlined because MySQL rejects
  // placeholders for LIMIT/OFFSET in some prepared-statement modes.
  const limit = Number(pageSize);
  const offset = (Number(page) - 1) * limit;
  if (!Number.isInteger(limit) || !Number.isInteger(offset)) throw new Error('invalid pagination');

  const [rows, countRows] = await Promise.all([
    query(
      `SELECT ${LIST_COLUMNS} ${LIST_FROM} WHERE ${where}
       ORDER BY t.updated_at DESC, t.id DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    ),
    query(`SELECT COUNT(*) AS total ${LIST_FROM} WHERE ${where}`, params),
  ]);
  return { items: rows.map(mapListRow), total: Number(countRows[0].total), page, page_size: limit };
}

/** The raw ticket row (not deleted), or 404. Pass a transaction connection to lock it. */
export async function findTicketOr404(id, { conn = pool, forUpdate = false } = {}) {
  const [rows] = await conn.execute(
    `SELECT id, title, description, priority, category_id, status, reporter_id, assignee_id
     FROM tickets WHERE id = ? AND ${notDeleted()}${forUpdate ? ' FOR UPDATE' : ''}`,
    [id],
  );
  if (!rows[0]) throw notFound('找不到這張工單');
  return rows[0];
}

/** Who may see / comment on a ticket (SPEC 3). */
export function canViewTicket(user, ticket) {
  if (user.role === 'admin') return true;
  if (user.role === 'reporter') return ticket.reporter_id === user.id;
  if (user.role === 'assignee') return ticket.assignee_id === user.id;
  return false;
}

/** 404 if missing/deleted, 403 if the user may not see it (X-3), else the raw row. */
export async function findViewableTicket(user, id) {
  const ticket = await findTicketOr404(id);
  if (!canViewTicket(user, ticket)) throw forbidden();
  return ticket;
}

/** Full detail: category, people, attachments, comments, reassign history (SPEC 6.2). */
export async function getTicketDetail(id) {
  const rows = await query(
    `SELECT ${LIST_COLUMNS}, t.description ${LIST_FROM} WHERE t.id = ? AND ${notDeleted('t')}`,
    [id],
  );
  if (!rows[0]) throw notFound('找不到這張工單');

  const [attachments, comments, logs] = await Promise.all([
    query(
      `SELECT id, original_name, mime_type, size_bytes, created_at
       FROM ticket_attachments WHERE ticket_id = ? ORDER BY id`,
      [id],
    ),
    query(
      `SELECT tc.id, tc.content, tc.created_at, u.id AS author_id, u.display_name AS author_name, u.role AS author_role
       FROM ticket_comments tc JOIN users u ON u.id = tc.author_id
       WHERE tc.ticket_id = ? ORDER BY tc.created_at, tc.id`,
      [id],
    ),
    query(
      `SELECT rl.id, rl.reason, rl.created_at,
              f.id AS from_id, f.display_name AS from_name,
              tt.id AS to_id, tt.display_name AS to_name,
              op.id AS op_id, op.display_name AS op_name
       FROM reassign_logs rl
       JOIN users f ON f.id = rl.from_assignee_id
       JOIN users tt ON tt.id = rl.to_assignee_id
       JOIN users op ON op.id = rl.operated_by
       WHERE rl.ticket_id = ? ORDER BY rl.created_at, rl.id`,
      [id],
    ),
  ]);

  return {
    ...mapListRow(rows[0]),
    description: rows[0].description,
    attachments,
    comments: comments.map((c) => ({
      id: c.id,
      content: c.content,
      created_at: c.created_at,
      author: { id: c.author_id, display_name: c.author_name, role: c.author_role },
    })),
    reassign_logs: logs.map((l) => ({
      id: l.id,
      reason: l.reason,
      created_at: l.created_at,
      from_assignee: { id: l.from_id, display_name: l.from_name },
      to_assignee: { id: l.to_id, display_name: l.to_name },
      operated_by: { id: l.op_id, display_name: l.op_name },
    })),
  };
}
