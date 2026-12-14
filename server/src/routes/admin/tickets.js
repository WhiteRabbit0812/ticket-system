import { Router } from 'express';
import { z } from 'zod';
import { badRequest, parseOrThrow } from '../../errors.js';
import {
  assignTicket,
  listAdminTickets,
  listDeletedTickets,
  restoreTicket,
  softDeleteTicket,
  updateByAdmin,
} from '../../services/adminTicketService.js';
import { getTicketDetail } from '../../services/ticketQueries.js';
import {
  descriptionField,
  idField,
  optionalIdField,
  paginationSchema,
  parseRouteId,
  priorityField,
  statusField,
  titleField,
} from '../../validation.js';

// Mounted under /api/admin, which already applies authenticate + requireRole('admin') (T1.3).
const router = Router();

const listSchema = paginationSchema.extend({
  status: statusField.optional(),
  unassigned: z.enum(['true', 'false'], { error: 'unassigned 只能是 true 或 false' }).optional(),
  priority: priorityField.optional(),
  category_id: optionalIdField('分類不正確'),
  assignee_id: optionalIdField('處理者不正確'),
  q: z.string().trim().max(100, '關鍵字最多 100 字').optional(),
});

const editSchema = z.object({
  title: titleField,
  description: descriptionField,
  priority: priorityField,
  category_id: idField('請選擇分類'),
  status: statusField,
});

// GET /api/admin/tickets (T1.1)
router.get('/', async (req, res) => {
  const f = parseOrThrow(listSchema, req.query);
  res.json(await listAdminTickets({ ...f, unassigned: f.unassigned === 'true', q: f.q || undefined }));
});

// GET /api/admin/tickets/deleted — soft-deleted tickets (US8). Declared before /:id routes.
router.get('/deleted', async (req, res) => {
  res.json(await listDeletedTickets(parseOrThrow(paginationSchema, req.query)));
});

// POST /api/admin/tickets/:id/restore — undo a soft delete (US8)
router.post('/:id/restore', async (req, res) => {
  const id = parseRouteId(req.params.id);
  await restoreTicket(id);
  res.json(await getTicketDetail(id));
});

// PATCH /api/admin/tickets/:id/assignee — assign or reassign (T2.1, T2.3, SPEC 5.2)
router.patch('/:id/assignee', async (req, res) => {
  const id = parseRouteId(req.params.id);
  const result = await assignTicket(req.user, id, req.body);
  res.json({ result, ticket: await getTicketDetail(id) });
});

// PUT /api/admin/tickets/:id — global edit (T3.1, SPEC 5.3)
router.put('/:id', async (req, res) => {
  const id = parseRouteId(req.params.id);
  if (req.body && Object.hasOwn(req.body, 'assignee_id')) {
    throw badRequest('USE_ASSIGN_API', '處理者請用「指派／改派」變更', { assignee_id: '處理者請用「指派／改派」變更' });
  }
  const input = parseOrThrow(editSchema, req.body ?? {});
  await updateByAdmin(id, input);
  res.json(await getTicketDetail(id));
});

// DELETE /api/admin/tickets/:id — soft delete (T4.1)
router.delete('/:id', async (req, res) => {
  const id = parseRouteId(req.params.id);
  await softDeleteTicket(req.user, id);
  res.status(204).end();
});

export default router;
