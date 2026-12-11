import { z } from 'zod';
import { notFound } from './errors.js';

export const PRIORITIES = ['low', 'medium', 'high'];
export const STATUSES = ['unassigned', 'assigned', 'in_progress', 'resolved', 'closed'];

// Ticket fields (SPEC 5.3). Messages are shown to users as-is.
export const titleField = z
  .string({ error: '標題不能空白' })
  .trim()
  .min(1, '標題不能空白')
  .max(100, '標題最多 100 字');

export const descriptionField = z
  .string({ error: '請填寫問題描述' })
  .trim()
  .min(1, '請填寫問題描述')
  .max(10000, '問題描述最多 10000 字');

export const priorityField = z.enum(PRIORITIES, { error: '緊急程度不正確' });
export const statusField = z.enum(STATUSES, { error: '狀態不正確' });

/** Positive integer id, accepting numeric strings (multipart / query values). */
export const idField = (message) =>
  z.coerce.number({ error: message }).int(message).positive(message);

/** Optional id: '', null and undefined all mean "not given". */
export const optionalIdField = (message) =>
  z.preprocess((v) => (v === '' || v === null ? undefined : v), idField(message).optional());

// PATCH /admin/tickets/:id/assignee body (SPEC 5.2). `reason` rules are checked in the service
// because they only apply to reassignment.
export const assignSchema = z.object({
  assignee_id: idField('請選擇處理者'),
  reason: z.string({ error: '改派原因格式不正確' }).optional().nullable(),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1, '頁碼不正確').default(1),
  page_size: z.coerce.number().int().min(1, '每頁筆數不正確').max(100, '每頁最多 100 筆').default(20),
});

/** Route param → positive integer, or 404 (a malformed id cannot name an existing ticket). */
export function parseRouteId(value, message = '找不到這張工單') {
  const n = Number(value);
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(n) || n <= 0) throw notFound(message);
  return n;
}
