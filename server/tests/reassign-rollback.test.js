import { describe, expect, it, vi } from 'vitest';
import { query } from '../src/db.js';
import { api, bearer, loginAs, ticketIdByTitle, ticketRow, userId } from './helpers.js';

// Make the reassign_logs INSERT (the second SQL statement of a reassignment) fail.
vi.mock('../src/services/reassignLogs.js', () => ({
  insertReassignLog: vi.fn(async () => {
    throw new Error('simulated reassign_logs failure');
  }),
}));

describe('D3 改派交易', () => {
  it('X-D3-3 reassign_logs 寫入失敗 → 500，assignee_id 沒有被改（交易已 rollback）', async () => {
    const admin = await loginAs('admin');
    const id = await ticketIdByTitle('印表機一直卡紙'); // assigned to 小明
    const before = await ticketRow(id);

    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await api()
      .patch(`/api/admin/tickets/${id}/assignee`)
      .set(bearer(admin))
      .send({ assignee_id: await userId('hua'), reason: '請假' });
    errors.mockRestore();

    expect(res.status).toBe(500);
    expect(res.body.error).toEqual({ code: 'INTERNAL_ERROR', message: '系統發生錯誤' });
    expect(JSON.stringify(res.body)).not.toContain('simulated');

    expect(await ticketRow(id)).toEqual(before);
    expect(before.assignee_id).toBe(await userId('ming'));
    const logs = await query('SELECT COUNT(*) n FROM reassign_logs WHERE ticket_id = ?', [id]);
    expect(Number(logs[0].n)).toBe(0);
  });
});
