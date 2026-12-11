// Write side for reporter / assignee ticket actions (SPEC 5.1, 5.3, 5.7, 5.8).
import { query, withTransaction } from '../db.js';
import { badRequest, forbidden } from '../errors.js';
import { storeFiles, validateFiles } from './attachments.js';
import { assertActiveAssignee, assertCategory } from './lookups.js';
import { canViewTicket, findTicketOr404 } from './ticketQueries.js';

/**
 * Reporter creates a ticket (SPEC 5.1): no assignee → unassigned; with one → assigned.
 * Ticket and attachment rows are inserted in one transaction; files are removed if it fails.
 */
export async function createTicket(user, input, files) {
  await assertCategory(input.category_id, { activeOnly: true });
  if (input.assignee_id) await assertActiveAssignee(input.assignee_id);
  validateFiles(files);

  const { stored, cleanup } = await storeFiles(files);
  try {
    return await withTransaction(async (conn) => {
      const [res] = await conn.execute(
        `INSERT INTO tickets (title, description, priority, category_id, status, reporter_id, assignee_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          input.title,
          input.description,
          input.priority,
          input.category_id,
          input.assignee_id ? 'assigned' : 'unassigned',
          user.id,
          input.assignee_id ?? null,
        ],
      );
      for (const f of stored) {
        await conn.execute(
          `INSERT INTO ticket_attachments (ticket_id, original_name, stored_name, mime_type, size_bytes, uploaded_by)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [res.insertId, f.original_name, f.stored_name, f.mime_type, f.size_bytes, user.id],
        );
      }
      return res.insertId;
    });
  } catch (err) {
    await cleanup();
    throw err;
  }
}

/**
 * Reporter edits their own ticket (SPEC 5.3). Not allowed once closed.
 * May pick an assignee only while unassigned (→ assigned); otherwise admin must reassign.
 * All checks run before the single UPDATE, so a failed validation changes nothing.
 */
export async function updateByReporter(user, ticketId, input) {
  await withTransaction(async (conn) => {
    const ticket = await findTicketOr404(ticketId, { conn, forUpdate: true });
    if (ticket.reporter_id !== user.id) throw forbidden();
    if (ticket.status === 'closed') throw badRequest('TICKET_CLOSED', '已關閉的工單不能編輯');

    const sets = [];
    const params = [];
    for (const field of ['title', 'description', 'priority', 'category_id']) {
      if (input[field] !== undefined) {
        sets.push(`${field} = ?`);
        params.push(input[field]);
      }
    }
    if (input.category_id !== undefined && input.category_id !== ticket.category_id) {
      await assertCategory(input.category_id, { activeOnly: true, conn });
    }

    if (input.assignee_id !== undefined && input.assignee_id !== ticket.assignee_id) {
      if (ticket.assignee_id !== null) {
        throw badRequest('ASSIGNEE_LOCKED', '已有處理者，如需更換請聯絡管理者改派', {
          assignee_id: '已有處理者，如需更換請聯絡管理者改派',
        });
      }
      await assertActiveAssignee(input.assignee_id, conn);
      sets.push("assignee_id = ?, status = 'assigned'");
      params.push(input.assignee_id);
    }

    if (sets.length === 0) return;
    await conn.execute(`UPDATE tickets SET ${sets.join(', ')} WHERE id = ?`, [...params, ticketId]);
  });
}

// assignee's own transitions (SPEC 5.1, D4)
const ASSIGNEE_NEXT = { assigned: 'in_progress', in_progress: 'resolved', resolved: 'closed' };

/**
 * PATCH /tickets/:id/status (SPEC 6.2): the ticket's assignee moves it forward one step;
 * admin may only close a resolved ticket. Anything else → INVALID_STATUS_TRANSITION.
 */
export async function changeStatus(user, ticketId, toStatus) {
  await withTransaction(async (conn) => {
    const ticket = await findTicketOr404(ticketId, { conn, forUpdate: true });

    if (user.role === 'assignee') {
      if (ticket.assignee_id !== user.id) throw forbidden();
      if (ASSIGNEE_NEXT[ticket.status] !== toStatus) throw invalidTransition();
    } else if (user.role === 'admin') {
      if (!(ticket.status === 'resolved' && toStatus === 'closed')) throw invalidTransition();
    } else {
      throw forbidden();
    }

    await conn.execute('UPDATE tickets SET status = ? WHERE id = ?', [toStatus, ticketId]);
  });
}

export function invalidTransition(message = '不能變更為這個狀態') {
  return badRequest('INVALID_STATUS_TRANSITION', message, { status: message });
}

/** Anyone who can see the ticket can comment (SPEC 5.8). Comments are never edited or deleted. */
export async function addComment(user, ticketId, content) {
  const ticket = await findTicketOr404(ticketId);
  if (!canViewTicket(user, ticket)) throw forbidden();
  const res = await query('INSERT INTO ticket_comments (ticket_id, author_id, content) VALUES (?, ?, ?)', [
    ticketId,
    user.id,
    content,
  ]);
  const rows = await query('SELECT id, content, created_at FROM ticket_comments WHERE id = ?', [res.insertId]);
  return {
    ...rows[0],
    author: { id: user.id, display_name: user.display_name, role: user.role },
  };
}
