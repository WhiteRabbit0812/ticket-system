// Admin ticket actions: list (US1), assign / reassign (US2), global edit (US3), soft delete (US4).
import { isDeleted, notDeleted, query, withTransaction } from '../db.js';
import { badRequest, notFound, parseOrThrow } from '../errors.js';
import { assertActiveAssignee, assertCategory } from './lookups.js';
import { insertReassignLog } from './reassignLogs.js';
import { findTicketOr404, listTickets } from './ticketQueries.js';
import { invalidTransition } from './ticketService.js';
import { assignSchema } from '../validation.js';

/** Escape %, _ and \ so user input matches literally inside LIKE (SPEC 6.3). */
export function escapeLike(value) {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * GET /admin/tickets (T1.1). All filters are optional and combined with AND.
 * unassigned_count is the number of unassigned (not deleted) tickets overall, for the
 * 「未指派」 quick-filter button (AC1.1).
 */
export async function listAdminTickets(filters) {
  const conditions = [];
  const params = [];
  if (filters.unassigned) {
    conditions.push("t.status = 'unassigned'");
  } else if (filters.status) {
    conditions.push('t.status = ?');
    params.push(filters.status);
  }
  if (filters.priority) {
    conditions.push('t.priority = ?');
    params.push(filters.priority);
  }
  if (filters.category_id) {
    conditions.push('t.category_id = ?');
    params.push(filters.category_id);
  }
  if (filters.assignee_id) {
    conditions.push('t.assignee_id = ?');
    params.push(filters.assignee_id);
  }
  if (filters.q) {
    const pattern = `%${escapeLike(filters.q)}%`;
    conditions.push("(t.title LIKE ? ESCAPE '\\\\' OR t.description LIKE ? ESCAPE '\\\\')");
    params.push(pattern, pattern);
  }

  const [list, countRows] = await Promise.all([
    listTickets({ conditions, params, page: filters.page, pageSize: filters.page_size }),
    query(`SELECT COUNT(*) AS n FROM tickets WHERE status = 'unassigned' AND ${notDeleted()}`),
  ]);
  return { ...list, unassigned_count: Number(countRows[0].n) };
}

/**
 * PATCH /admin/tickets/:id/assignee (SPEC 5.2, D2, D3).
 * Check order follows the D3 sequence diagram: (admin — done by middleware) → ticket exists →
 * target is an active assignee → reassign rules. Reassignment updates the ticket and writes
 * reassign_logs in ONE transaction; any failure rolls both back.
 * @returns {'assigned' | 'reassigned'}
 */
export async function assignTicket(admin, ticketId, body) {
  return withTransaction(async (conn) => {
    const ticket = await findTicketOr404(ticketId, { conn, forUpdate: true }); // step 2
    const input = parseOrThrow(assignSchema, body ?? {});
    await assertActiveAssignee(input.assignee_id, conn); // step 3

    if (ticket.assignee_id === null) {
      // First assignment: unassigned → assigned. Not logged.
      await conn.execute("UPDATE tickets SET assignee_id = ?, status = 'assigned' WHERE id = ?", [
        input.assignee_id,
        ticketId,
      ]);
      return 'assigned';
    }

    // step 4: reassignment rules
    const reason = (input.reason ?? '').trim();
    if (!reason) {
      throw badRequest('REASSIGN_REASON_REQUIRED', '請填寫改派原因', { reason: '請填寫改派原因' });
    }
    if (reason.length > 255) {
      throw badRequest('VALIDATION_ERROR', '改派原因最多 255 字', { reason: '改派原因最多 255 字' });
    }
    if (input.assignee_id === ticket.assignee_id) {
      throw badRequest('SAME_ASSIGNEE', '新處理者和原處理者相同', { assignee_id: '新處理者和原處理者相同' });
    }
    if (ticket.status === 'resolved' || ticket.status === 'closed') {
      throw invalidTransition('已解決或已關閉的工單不能改派');
    }

    // step 5: status unchanged; ticket + log together
    await conn.execute('UPDATE tickets SET assignee_id = ? WHERE id = ?', [input.assignee_id, ticketId]);
    await insertReassignLog(conn, {
      ticketId,
      fromAssigneeId: ticket.assignee_id,
      toAssigneeId: input.assignee_id,
      reason,
      operatedBy: admin.id,
    });
    return 'reassigned';
  });
}

/**
 * PUT /admin/tickets/:id (US3, T3.1, SPEC 5.3). Admin may set the status directly but must keep
 * 「unassigned ⇔ no assignee」: the assignee itself only changes through the assign API.
 * Validation happens before the single UPDATE, so a rejected edit changes nothing (AC3.2).
 */
export async function updateByAdmin(ticketId, input) {
  await withTransaction(async (conn) => {
    const ticket = await findTicketOr404(ticketId, { conn, forUpdate: true });
    if (ticket.assignee_id !== null && input.status === 'unassigned') {
      throw invalidTransition('已有處理者的工單不能改成未指派');
    }
    if (ticket.assignee_id === null && input.status !== 'unassigned') {
      throw invalidTransition('請先用「指派」選擇處理者');
    }
    if (input.category_id !== ticket.category_id) {
      await assertCategory(input.category_id, { conn });
    }
    await conn.execute(
      'UPDATE tickets SET title = ?, description = ?, priority = ?, category_id = ?, status = ? WHERE id = ?',
      [input.title, input.description, input.priority, input.category_id, input.status, ticketId],
    );
  });
}

/** DELETE /admin/tickets/:id (US4, T4.1): soft delete only; the row stays in the database. */
export async function softDeleteTicket(admin, ticketId) {
  const res = await query(
    `UPDATE tickets SET deleted_at = NOW(), deleted_by = ? WHERE id = ? AND ${notDeleted()}`,
    [admin.id, ticketId],
  );
  if (res.affectedRows === 0) throw notFound('找不到這張工單');
}

/**
 * GET /admin/tickets/deleted (US8): the soft-deleted tickets, newest deletion first, with who
 * deleted them. This is the only list that reads deleted rows (isDeleted() from db.js).
 */
export async function listDeletedTickets({ page, page_size: pageSize }) {
  const limit = Number(pageSize);
  const offset = (Number(page) - 1) * limit;
  if (!Number.isInteger(limit) || !Number.isInteger(offset)) throw new Error('invalid pagination');
  const [rows, countRows] = await Promise.all([
    query(
      `SELECT t.id, t.title, t.status, t.priority, t.deleted_at,
              c.name AS category_name, r.display_name AS reporter_name,
              a.display_name AS assignee_name, d.display_name AS deleted_by_name
       FROM tickets t
       JOIN categories c ON c.id = t.category_id
       JOIN users r ON r.id = t.reporter_id
       LEFT JOIN users a ON a.id = t.assignee_id
       LEFT JOIN users d ON d.id = t.deleted_by
       WHERE ${isDeleted('t')}
       ORDER BY t.deleted_at DESC, t.id DESC LIMIT ${limit} OFFSET ${offset}`,
    ),
    query(`SELECT COUNT(*) AS total FROM tickets WHERE ${isDeleted()}`),
  ]);
  return {
    items: rows.map((row) => ({
      id: row.id,
      title: row.title,
      status: row.status,
      priority: row.priority,
      category: { name: row.category_name },
      reporter: { display_name: row.reporter_name },
      assignee: row.assignee_name ? { display_name: row.assignee_name } : null,
      deleted_at: row.deleted_at,
      deleted_by: row.deleted_by_name ? { display_name: row.deleted_by_name } : null,
    })),
    total: Number(countRows[0].total),
    page,
    page_size: limit,
  };
}

/**
 * POST /admin/tickets/:id/restore (US8): undo a soft delete. Status, assignee, comments and
 * attachments are untouched, so the ticket comes back exactly as it was. 404 when the ticket
 * does not exist or is not deleted.
 */
export async function restoreTicket(ticketId) {
  const res = await query(
    `UPDATE tickets SET deleted_at = NULL, deleted_by = NULL WHERE id = ? AND ${isDeleted()}`,
    [ticketId],
  );
  if (res.affectedRows === 0) throw notFound('找不到這張已刪除的工單');
}
