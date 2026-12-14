import { beforeAll, describe, expect, it } from 'vitest';
import { query } from '../src/db.js';
import { api, bearer, createTicketAs, loginAs, ticketIdByTitle, ticketRow } from './helpers.js';

let t; // tokens by username
beforeAll(async () => {
  t = {};
  for (const u of ['admin', 'ming', 'hua', 'mei']) t[u] = await loginAs(u);
});

const dashboard = () => api().get('/api/admin/dashboard').set(bearer(t.admin));

// ---------------------------------------------------------------- US7
describe('US7 管理者儀表板（GET /api/admin/dashboard）', () => {
  it('AC7.1 種子資料：各狀態件數、未結件數、未結工單的優先度分布正確', async () => {
    const res = await dashboard();
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(10);
    expect(res.body.open).toBe(7);
    expect(res.body.by_status).toEqual({ unassigned: 3, assigned: 2, in_progress: 2, resolved: 1, closed: 2 });
    expect(res.body.open_by_priority).toEqual({ high: 3, medium: 2, low: 2 });
    expect(res.body.deleted_count).toBe(0);
  });

  it('AC7.2 處理者負載：小明、小華各有 2 張未結工單；分類統計含總數與未結數', async () => {
    const { workload, by_category } = (await dashboard()).body;
    expect(workload.map((w) => [w.display_name, w.assigned, w.in_progress, w.open])).toEqual([
      ['小明', 1, 1, 2],
      ['小華', 1, 1, 2],
    ]);
    expect(by_category.find((c) => c.name === '軟體問題')).toMatchObject({ total: 4, open: 3 });
    expect(by_category.find((c) => c.name === '硬體問題')).toMatchObject({ total: 3, open: 2 });
  });

  it('AC7.3 最近改派紀錄顯示種子資料的「小明 → 小華」', async () => {
    const { recent_reassigns } = (await dashboard()).body;
    expect(recent_reassigns[0]).toMatchObject({ from: '小明', to: '小華', reason: '小明本週請假' });
  });

  it('AC7.4 已刪除的工單不列入統計；deleted_count 增加 1', async () => {
    const before = (await dashboard()).body;
    const created = await createTicketAs(t.mei, { title: '儀表板刪除測試' });
    expect((await dashboard()).body.by_status.unassigned).toBe(before.by_status.unassigned + 1);
    await api().delete(`/api/admin/tickets/${created.body.id}`).set(bearer(t.admin));
    const after = (await dashboard()).body;
    expect(after.by_status).toEqual(before.by_status);
    expect(after.deleted_count).toBe(before.deleted_count + 1);
  });

  it('AC7.5 非管理者呼叫回 403，未登入回 401', async () => {
    for (const who of ['mei', 'ming']) {
      expect((await api().get('/api/admin/dashboard').set(bearer(t[who]))).status, who).toBe(403);
    }
    expect((await api().get('/api/admin/dashboard')).status).toBe(401);
  });
});

// ---------------------------------------------------------------- US8
describe('US8 已刪除工單與還原', () => {
  it('AC8.1 刪除後出現在「已刪除工單」清單，顯示刪除者；一般清單看不到', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙');
    expect((await api().delete(`/api/admin/tickets/${id}`).set(bearer(t.admin))).status).toBe(204);

    const deleted = await api().get('/api/admin/tickets/deleted').set(bearer(t.admin));
    expect(deleted.status).toBe(200);
    const row = deleted.body.items.find((i) => i.id === id);
    expect(row).toMatchObject({ title: '印表機一直卡紙', status: 'assigned', deleted_by: { display_name: '系統管理者' } });
    expect(row.deleted_at).toBeTruthy();

    const list = await api().get('/api/admin/tickets?page_size=100').set(bearer(t.admin));
    expect(list.body.items.some((i) => i.id === id)).toBe(false);
  });

  it('AC8.2 還原後狀態、處理者不變，處理者又看得到這張工單', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙');
    const res = await api().post(`/api/admin/tickets/${id}/restore`).set(bearer(t.admin));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, status: 'assigned', assignee: { display_name: '小明' } });

    const row = await ticketRow(id);
    expect(row.deleted_at).toBeNull();
    expect(row.deleted_by).toBeNull();
    expect((await api().get(`/api/tickets/${id}`).set(bearer(t.ming))).status).toBe(200);
    const deleted = await api().get('/api/admin/tickets/deleted').set(bearer(t.admin));
    expect(deleted.body.items.some((i) => i.id === id)).toBe(false);
  });

  it('AC8.3 還原沒被刪除或不存在的工單回 404', async () => {
    const id = await ticketIdByTitle('螢幕畫面閃爍');
    expect((await api().post(`/api/admin/tickets/${id}/restore`).set(bearer(t.admin))).status).toBe(404);
    expect((await api().post('/api/admin/tickets/999999/restore').set(bearer(t.admin))).status).toBe(404);
  });

  it('AC8.4 回報者、處理者不能看已刪除清單、也不能還原（403）', async () => {
    const [{ id }] = await query('SELECT id FROM tickets LIMIT 1');
    for (const who of ['mei', 'ming']) {
      expect((await api().get('/api/admin/tickets/deleted').set(bearer(t[who]))).status, who).toBe(403);
      expect((await api().post(`/api/admin/tickets/${id}/restore`).set(bearer(t[who]))).status, who).toBe(403);
    }
  });
});

// ---------------------------------------------------------------- US6（停用／啟用）
describe('US6 分類停用／啟用', () => {
  it('AC6.4 停用「帳號問題」：建單下拉看不到、用它建單回 400；舊工單照常顯示；重新啟用後恢復', async () => {
    const [{ id: catId }] = await query("SELECT id FROM categories WHERE name = '帳號問題'");
    const off = await api().patch(`/api/admin/categories/${catId}`).set(bearer(t.admin)).send({ is_active: false });
    expect(off.body).toMatchObject({ is_active: false });

    const options = await api().get('/api/categories').set(bearer(t.mei));
    expect(options.body.some((c) => c.id === catId)).toBe(false);
    expect((await createTicketAs(t.mei, { category_id: String(catId) })).status).toBe(400);

    const oldId = await ticketIdByTitle('新進同仁需要開通系統帳號');
    const detail = await api().get(`/api/tickets/${oldId}`).set(bearer(t.mei));
    expect(detail.body.category.name).toBe('帳號問題');

    await api().patch(`/api/admin/categories/${catId}`).set(bearer(t.admin)).send({ is_active: true });
    expect((await createTicketAs(t.mei, { category_id: String(catId) })).status).toBe(201);
  });
});
