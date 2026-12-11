import { stat } from 'node:fs/promises';
import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { notFound, parseOrThrow } from '../errors.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/requireRole.js';
import { ticketFilesUpload } from '../middleware/upload.js';
import { storedFilePath } from '../services/attachments.js';
import { findViewableTicket, getTicketDetail, listTickets } from '../services/ticketQueries.js';
import { addComment, changeStatus, createTicket, updateByReporter } from '../services/ticketService.js';
import {
  descriptionField,
  idField,
  optionalIdField,
  paginationSchema,
  parseRouteId,
  priorityField,
  statusField,
  titleField,
} from '../validation.js';

const router = Router();
router.use(authenticate);

const createSchema = z.object({
  title: titleField,
  description: descriptionField,
  priority: priorityField,
  category_id: idField('請選擇分類'),
  assignee_id: optionalIdField('指定的人不是可用的處理者'),
});

const reporterEditSchema = z.object({
  title: titleField.optional(),
  description: descriptionField.optional(),
  priority: priorityField.optional(),
  category_id: idField('請選擇分類').optional(),
  assignee_id: optionalIdField('指定的人不是可用的處理者'),
});

const assignedListSchema = paginationSchema.extend({ status: statusField.optional() });

const commentSchema = z.object({
  content: z
    .string({ error: '請輸入留言內容' })
    .trim()
    .min(1, '請輸入留言內容')
    .max(2000, '留言最多 2000 字'),
});

// POST /api/tickets — reporter creates a ticket (multipart, files[]).
router.post('/', requireRole('reporter'), ticketFilesUpload, async (req, res) => {
  const input = parseOrThrow(createSchema, req.body ?? {});
  const id = await createTicket(req.user, input, req.files ?? []);
  res.status(201).json(await getTicketDetail(id));
});

// GET /api/tickets/reported — tickets I created.
router.get('/reported', requireRole('reporter'), async (req, res) => {
  const { page, page_size } = parseOrThrow(paginationSchema, req.query);
  res.json(await listTickets({ conditions: ['t.reporter_id = ?'], params: [req.user.id], page, pageSize: page_size }));
});

// GET /api/tickets/assigned — tickets assigned to me, optional ?status=.
router.get('/assigned', requireRole('assignee'), async (req, res) => {
  const { page, page_size, status } = parseOrThrow(assignedListSchema, req.query);
  const conditions = ['t.assignee_id = ?'];
  const params = [req.user.id];
  if (status) {
    conditions.push('t.status = ?');
    params.push(status);
  }
  res.json(await listTickets({ conditions, params, page, pageSize: page_size }));
});

// GET /api/tickets/:id — detail, for whoever may see it (SPEC 3).
router.get('/:id', async (req, res) => {
  const id = parseRouteId(req.params.id);
  await findViewableTicket(req.user, id);
  res.json(await getTicketDetail(id));
});

// PATCH /api/tickets/:id — reporter edits own ticket (SPEC 5.3).
router.patch('/:id', requireRole('reporter'), async (req, res) => {
  const id = parseRouteId(req.params.id);
  const input = parseOrThrow(reporterEditSchema, req.body ?? {});
  await updateByReporter(req.user, id, input);
  res.json(await getTicketDetail(id));
});

// PATCH /api/tickets/:id/status — assignee moves own ticket; admin closes resolved (SPEC 5.1).
router.patch('/:id/status', requireRole('assignee', 'admin'), async (req, res) => {
  const id = parseRouteId(req.params.id);
  const { status } = parseOrThrow(z.object({ status: statusField }), req.body ?? {});
  await changeStatus(req.user, id, status);
  res.json(await getTicketDetail(id));
});

// POST /api/tickets/:id/comments
router.post('/:id/comments', async (req, res) => {
  const id = parseRouteId(req.params.id);
  const { content } = parseOrThrow(commentSchema, req.body ?? {});
  res.status(201).json(await addComment(req.user, id, content));
});

// GET /api/tickets/:id/attachments/:attachmentId — same permission as the detail (SPEC 5.7).
router.get('/:id/attachments/:attachmentId', async (req, res) => {
  const id = parseRouteId(req.params.id);
  const attachmentId = parseRouteId(req.params.attachmentId, '找不到這個附件');
  await findViewableTicket(req.user, id);

  const rows = await query(
    'SELECT original_name, stored_name, mime_type FROM ticket_attachments WHERE id = ? AND ticket_id = ?',
    [attachmentId, id],
  );
  const file = rows[0];
  if (!file) throw notFound('找不到這個附件');

  const filePath = storedFilePath(file.stored_name);
  try {
    await stat(filePath);
  } catch {
    throw notFound('找不到這個附件');
  }

  // Always a download, never rendered inline, and the browser must not guess the type.
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cache-Control', 'private, no-store');
  res.attachment(file.original_name);
  res.type(file.mime_type);
  await new Promise((resolve, reject) => {
    res.sendFile(filePath, (err) => {
      if (err && !res.headersSent) reject(notFound('找不到這個附件'));
      else resolve();
    });
  });
});

export default router;
