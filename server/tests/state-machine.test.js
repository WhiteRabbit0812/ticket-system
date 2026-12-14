// D4 state diagram as a parameterized test table: every (from, to) pair is tried, and only the
// arrows drawn in D4 may succeed (SPEC 5.1). Same idea as pytest.mark.parametrize.
import { beforeAll, describe, expect, it } from 'vitest';
import { query } from '../src/db.js';
import { api, bearer, createTicketAs, loginAs, ticketRow, userId } from './helpers.js';

const STATUSES = ['unassigned', 'assigned', 'in_progress', 'resolved', 'closed'];
const FROM = ['assigned', 'in_progress', 'resolved', 'closed'];

// Arrows in D4 for each role (everything else must be rejected with 400).
const ALLOWED = {
  assignee: new Set(['assigned>in_progress', 'in_progress>resolved', 'resolved>closed']),
  admin: new Set(['resolved>closed']),
};

let t;
let mingId;
beforeAll(async () => {
  t = { admin: await loginAs('admin'), ming: await loginAs('ming'), mei: await loginAs('mei') };
  mingId = await userId('ming');
});

/** A fresh ticket owned by 小明 in the given status. */
async function ticketIn(status) {
  const created = await createTicketAs(t.mei, { title: `D4 ${status}` });
  await query('UPDATE tickets SET status = ?, assignee_id = ? WHERE id = ?', [status, mingId, created.body.id]);
  return created.body.id;
}

const cases = (role) =>
  FROM.flatMap((from) => STATUSES.map((to) => [from, to, ALLOWED[role].has(`${from}>${to}`) ? 200 : 400]));

describe('X-D4 狀態機參數化測試：處理者', () => {
  it.each(cases('assignee'))('X-D4-1 處理者 %s → %s 回 %i', async (from, to, expected) => {
    const id = await ticketIn(from);
    const res = await api().patch(`/api/tickets/${id}/status`).set(bearer(t.ming)).send({ status: to });
    expect(res.status).toBe(expected);
    expect((await ticketRow(id)).status).toBe(expected === 200 ? to : from);
    if (expected === 400) expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });
});

describe('X-D4 狀態機參數化測試：管理者', () => {
  it.each(cases('admin'))('X-D4-2 管理者 %s → %s 回 %i', async (from, to, expected) => {
    const id = await ticketIn(from);
    const res = await api().patch(`/api/tickets/${id}/status`).set(bearer(t.admin)).send({ status: to });
    expect(res.status).toBe(expected);
    expect((await ticketRow(id)).status).toBe(expected === 200 ? to : from);
  });
});

describe('X-D4 狀態機參數化測試：回報者', () => {
  it.each(STATUSES)('X-D4-3 回報者不能改狀態（改成 %s 回 403）', async (to) => {
    const id = await ticketIn('assigned');
    const res = await api().patch(`/api/tickets/${id}/status`).set(bearer(t.mei)).send({ status: to });
    expect(res.status).toBe(403);
  });
});
