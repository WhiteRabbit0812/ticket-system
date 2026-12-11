import { beforeAll, describe, expect, it } from 'vitest';
import { query } from '../src/db.js';
import {
  api,
  bearer,
  categoryId,
  createTicketAs,
  loginAs,
  ticketIdByTitle,
  ticketRow,
  userId,
} from './helpers.js';

let t; // tokens by username
beforeAll(async () => {
  t = {};
  for (const u of ['admin', 'ming', 'hua', 'mei', 'jie']) t[u] = await loginAs(u);
});

const reassignLogCount = async (ticketId) =>
  Number((await query('SELECT COUNT(*) n FROM reassign_logs WHERE ticket_id = ?', [ticketId]))[0].n);

// ---------------------------------------------------------------- US1
describe('US1 檢視全部工單（GET /api/admin/tickets）', () => {
  it('AC1.1 種子資料 10 張工單中 3 張未指派：unassigned=true 只回傳那 3 張，unassigned_count = 3', async () => {
    const all = await api().get('/api/admin/tickets').set(bearer(t.admin));
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(10);
    expect(all.body.unassigned_count).toBe(3);

    const res = await api().get('/api/admin/tickets?unassigned=true').set(bearer(t.admin));
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(3);
    expect(res.body.unassigned_count).toBe(3);
    expect(res.body.items).toHaveLength(3);
    expect(res.body.items.every((i) => i.status === 'unassigned' && i.assignee === null)).toBe(true);
    expect(res.body).toMatchObject({ page: 1, page_size: 20 });
  });

  it('AC1.2 以 reporter 身分呼叫回 403「權限不足」', async () => {
    const res = await api().get('/api/admin/tickets').set(bearer(t.mei));
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('權限不足');
  });

  it('T1.3 所有 /api/admin/* 路由都擋非管理者', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙');
    const calls = [
      ['get', '/api/admin/tickets'],
      ['patch', `/api/admin/tickets/${id}/assignee`],
      ['put', `/api/admin/tickets/${id}`],
      ['delete', `/api/admin/tickets/${id}`],
      ['get', '/api/admin/users'],
      ['post', '/api/admin/users'],
      ['patch', `/api/admin/users/${await userId('mei')}`],
      ['get', '/api/admin/categories'],
      ['post', '/api/admin/categories'],
      ['patch', `/api/admin/categories/${await categoryId('硬體問題')}`],
    ];
    for (const who of ['mei', 'ming']) {
      for (const [method, url] of calls) {
        const res = await api()[method](url).set(bearer(t[who])).send({});
        expect(res.status, `${who} ${method} ${url}`).toBe(403);
      }
    }
    expect((await ticketRow(id)).deleted_at).toBeNull();
  });

  it('可依狀態、緊急程度、分類、處理者篩選', async () => {
    const byStatus = await api().get('/api/admin/tickets?status=closed').set(bearer(t.admin));
    expect(byStatus.body.items.every((i) => i.status === 'closed')).toBe(true);
    expect(byStatus.body.total).toBe(2);

    const byPriority = await api().get('/api/admin/tickets?priority=high').set(bearer(t.admin));
    expect(byPriority.body.items.every((i) => i.priority === 'high')).toBe(true);

    const cat = await categoryId('帳號問題');
    const byCategory = await api().get(`/api/admin/tickets?category_id=${cat}`).set(bearer(t.admin));
    expect(byCategory.body.items.every((i) => i.category.name === '帳號問題')).toBe(true);

    const ming = await userId('ming');
    const byAssignee = await api().get(`/api/admin/tickets?assignee_id=${ming}&status=in_progress`).set(bearer(t.admin));
    expect(byAssignee.body.items.map((i) => i.title)).toEqual(['忘記密碼無法登入請假系統']);
  });

  it('關鍵字搜尋標題或描述', async () => {
    const byTitle = await api().get(`/api/admin/tickets?q=${encodeURIComponent('印表機')}`).set(bearer(t.admin));
    expect(byTitle.body.items.map((i) => i.title)).toEqual(['印表機一直卡紙']);
    const byDesc = await api().get(`/api/admin/tickets?q=${encodeURIComponent('黑屏')}`).set(bearer(t.admin));
    expect(byDesc.body.items.map((i) => i.title)).toEqual(['螢幕畫面閃爍']);
  });

  it("X-5 q 傳入 ' OR 1=1 -- 和 % 不會回傳全部資料，也不會出現 SQL 錯誤", async () => {
    for (const q of ["' OR 1=1 --", '%', '_', '\\', '%%', "'; DROP TABLE tickets; --"]) {
      const res = await api().get(`/api/admin/tickets?q=${encodeURIComponent(q)}`).set(bearer(t.admin));
      expect(res.status, q).toBe(200);
      expect(res.body.total, q).toBe(0);
    }
    const stillThere = await api().get('/api/admin/tickets').set(bearer(t.admin));
    expect(stillThere.body.total).toBe(10);
  });

  it('% 和 _ 被當成一般字元搜尋', async () => {
    const created = await createTicketAs(t.mei, { title: '進度 100% 卡住_A' });
    const res = await api().get(`/api/admin/tickets?q=${encodeURIComponent('100%')}`).set(bearer(t.admin));
    expect(res.body.items.map((i) => i.id)).toEqual([created.body.id]);
    await query('UPDATE tickets SET deleted_at = NOW() WHERE id = ?', [created.body.id]);
  });

  it('分頁：page_size 預設 20、最多 100；不合法的篩選值回 400', async () => {
    const p = await api().get('/api/admin/tickets?page=2&page_size=4').set(bearer(t.admin));
    expect(p.body.items).toHaveLength(4);
    expect(p.body).toMatchObject({ page: 2, page_size: 4, total: 10 });
    for (const qs of ['page_size=101', 'page=0', 'status=done', 'priority=urgent', 'unassigned=yes', 'category_id=x']) {
      expect((await api().get(`/api/admin/tickets?${qs}`).set(bearer(t.admin))).status, qs).toBe(400);
    }
  });
});

// ---------------------------------------------------------------- US2
describe('US2 指派與改派（PATCH /api/admin/tickets/:id/assignee）', () => {
  let ticketId;
  beforeAll(async () => {
    ticketId = await ticketIdByTitle('新進同仁需要開通系統帳號'); // unassigned
  });

  it('AC2.1 把未指派工單指派給小明：狀態變 assigned、小明的清單出現、不寫 reassign_logs', async () => {
    const ming = await userId('ming');
    const res = await api().patch(`/api/admin/tickets/${ticketId}/assignee`).set(bearer(t.admin)).send({ assignee_id: ming });
    expect(res.status).toBe(200);
    expect(res.body.result).toBe('assigned');
    expect(res.body.ticket).toMatchObject({ status: 'assigned', assignee: { id: ming, display_name: '小明' } });

    const list = await api().get('/api/tickets/assigned?page_size=100').set(bearer(t.ming));
    expect(list.body.items.map((i) => i.id)).toContain(ticketId);
    expect(await reassignLogCount(ticketId)).toBe(0);
  });

  it('AC2.2 從小明改派給小華、原因「請假」：處理者變小華、狀態不變、reassign_logs 多一筆、詳情顯示原因', async () => {
    const hua = await userId('hua');
    const before = await ticketRow(ticketId);
    const res = await api()
      .patch(`/api/admin/tickets/${ticketId}/assignee`)
      .set(bearer(t.admin))
      .send({ assignee_id: hua, reason: '請假' });
    expect(res.status).toBe(200);
    expect(res.body.result).toBe('reassigned');
    expect(res.body.ticket).toMatchObject({ status: before.status, assignee: { display_name: '小華' } });

    const logs = await query('SELECT * FROM reassign_logs WHERE ticket_id = ?', [ticketId]);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      from_assignee_id: await userId('ming'),
      to_assignee_id: hua,
      reason: '請假',
      operated_by: await userId('admin'),
    });

    const detail = await api().get(`/api/tickets/${ticketId}`).set(bearer(t.mei));
    expect(detail.body.reassign_logs.at(-1)).toMatchObject({
      reason: '請假',
      from_assignee: { display_name: '小明' },
      to_assignee: { display_name: '小華' },
      operated_by: { display_name: '系統管理者' },
    });
  });

  it('T2.4 改派後新處理者看得到、原處理者看不到', async () => {
    const hua = await api().get('/api/tickets/assigned?page_size=100').set(bearer(t.hua));
    expect(hua.body.items.map((i) => i.id)).toContain(ticketId);
    const ming = await api().get('/api/tickets/assigned?page_size=100').set(bearer(t.ming));
    expect(ming.body.items.map((i) => i.id)).not.toContain(ticketId);
  });

  it('處理中的工單改派後狀態仍是處理中', async () => {
    const id = await ticketIdByTitle('文書軟體一直跳出授權提示'); // in_progress, 小華
    const res = await api()
      .patch(`/api/admin/tickets/${id}/assignee`)
      .set(bearer(t.admin))
      .send({ assignee_id: await userId('ming'), reason: '小華工作量太多' });
    expect(res.status).toBe(200);
    expect(res.body.ticket.status).toBe('in_progress');
  });

  it('X-D3-1 以 assignee 身分呼叫改派 API → 403，工單不變', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙');
    const before = await ticketRow(id);
    const res = await api()
      .patch(`/api/admin/tickets/${id}/assignee`)
      .set(bearer(t.ming))
      .send({ assignee_id: await userId('hua'), reason: '想換人' });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('權限不足');
    expect(await ticketRow(id)).toEqual(before);
    expect(await reassignLogCount(id)).toBe(0);
  });

  it('X-D3-2 改派時 reason 空白或只有空白字元 → 400「請填寫改派原因」，工單與 reassign_logs 都不變', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙'); // assigned to 小明
    const before = await ticketRow(id);
    for (const body of [{}, { reason: '' }, { reason: '   ' }, { reason: null }]) {
      const res = await api()
        .patch(`/api/admin/tickets/${id}/assignee`)
        .set(bearer(t.admin))
        .send({ assignee_id: await userId('hua'), ...body });
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error).toMatchObject({ code: 'REASSIGN_REASON_REQUIRED', message: '請填寫改派原因' });
      expect(res.body.error.fields.reason).toBe('請填寫改派原因');
    }
    expect(await ticketRow(id)).toEqual(before);
    expect(await reassignLogCount(id)).toBe(0);
  });

  it('改派原因超過 255 字 → 400', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙');
    const res = await api()
      .patch(`/api/admin/tickets/${id}/assignee`)
      .set(bearer(t.admin))
      .send({ assignee_id: await userId('hua'), reason: '久'.repeat(256) });
    expect(res.status).toBe(400);
    expect(await reassignLogCount(id)).toBe(0);
  });

  it('新處理者和原處理者相同 → 400 SAME_ASSIGNEE', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙');
    const res = await api()
      .patch(`/api/admin/tickets/${id}/assignee`)
      .set(bearer(t.admin))
      .send({ assignee_id: await userId('ming'), reason: '測試' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('SAME_ASSIGNEE');
  });

  it('已解決、已關閉的工單不能改派 → 400 INVALID_STATUS_TRANSITION', async () => {
    for (const title of ['螢幕畫面閃爍', '共用資料夾權限不足']) {
      const id = await ticketIdByTitle(title);
      const row = await ticketRow(id);
      const other = row.assignee_id === (await userId('ming')) ? 'hua' : 'ming';
      const res = await api()
        .patch(`/api/admin/tickets/${id}/assignee`)
        .set(bearer(t.admin))
        .send({ assignee_id: await userId(other), reason: '測試' });
      expect(res.status, title).toBe(400);
      expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
    }
  });

  it('X-1 指派給 reporter 或已停用的帳號 → 400 INVALID_ASSIGNEE', async () => {
    const id = await ticketIdByTitle('會議室投影機無法開機'); // unassigned
    const toReporter = await api()
      .patch(`/api/admin/tickets/${id}/assignee`)
      .set(bearer(t.admin))
      .send({ assignee_id: await userId('mei') });
    expect(toReporter.status).toBe(400);
    expect(toReporter.body.error).toMatchObject({ code: 'INVALID_ASSIGNEE', message: '指定的人不是可用的處理者' });

    await query("UPDATE users SET is_active = 0 WHERE username = 'hua'");
    try {
      const toDisabled = await api()
        .patch(`/api/admin/tickets/${id}/assignee`)
        .set(bearer(t.admin))
        .send({ assignee_id: await userId('hua') });
      expect(toDisabled.body.error.code).toBe('INVALID_ASSIGNEE');
    } finally {
      await query("UPDATE users SET is_active = 1 WHERE username = 'hua'");
    }
    expect((await ticketRow(id)).status).toBe('unassigned');
  });

  it('工單不存在或已刪除 → 404（在檢查處理者之前）', async () => {
    const res = await api()
      .patch('/api/admin/tickets/999999/assignee')
      .set(bearer(t.admin))
      .send({ assignee_id: await userId('mei') });
    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------- US3
describe('US3 全域編輯（PUT /api/admin/tickets/:id）', () => {
  const editBody = async (row, changes) => ({
    title: row.title,
    description: row.description,
    priority: row.priority,
    category_id: row.category_id,
    status: row.status,
    ...changes,
  });

  it('AC3.1 緊急程度從「低」改成「高」→ 200，重新查詢是 high', async () => {
    const id = await ticketIdByTitle('共用資料夾權限不足'); // low
    const row = await ticketRow(id);
    expect(row.priority).toBe('low');
    const res = await api().put(`/api/admin/tickets/${id}`).set(bearer(t.admin)).send(await editBody(row, { priority: 'high' }));
    expect(res.status).toBe(200);
    const again = await api().get(`/api/tickets/${id}`).set(bearer(t.admin));
    expect(again.body.priority).toBe('high');
  });

  it('AC3.2 標題改成空白（含只有空白字元）→ 400「標題不能空白」，資料庫完全沒變', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙');
    const before = await ticketRow(id);
    for (const title of ['', '   ', '\t\n']) {
      const res = await api()
        .put(`/api/admin/tickets/${id}`)
        .set(bearer(t.admin))
        .send(await editBody(before, { title, priority: 'high' }));
      expect(res.status).toBe(400);
      expect(res.body.error.message).toBe('標題不能空白');
    }
    expect(await ticketRow(id)).toEqual(before);
  });

  it('可以直接改狀態（例如重新開啟已關閉的工單）', async () => {
    const id = await ticketIdByTitle('瀏覽器開啟內部網站很慢'); // closed
    const row = await ticketRow(id);
    const res = await api().put(`/api/admin/tickets/${id}`).set(bearer(t.admin)).send(await editBody(row, { status: 'in_progress' }));
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('in_progress');
  });

  it('必須遵守「未指派 ⇔ 沒有處理者」', async () => {
    const assigned = await ticketRow(await ticketIdByTitle('電子郵件無法寄出附件'));
    const r1 = await api().put(`/api/admin/tickets/${assigned.id}`).set(bearer(t.admin)).send(await editBody(assigned, { status: 'unassigned' }));
    expect(r1.status).toBe(400);
    expect(r1.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    const unassigned = await ticketRow(await ticketIdByTitle('報表系統匯出 Excel 時出現錯誤'));
    const r2 = await api().put(`/api/admin/tickets/${unassigned.id}`).set(bearer(t.admin)).send(await editBody(unassigned, { status: 'assigned' }));
    expect(r2.status).toBe(400);
    expect(await ticketRow(unassigned.id)).toEqual(unassigned);
  });

  it('不能在編輯表單改處理者 → 400 USE_ASSIGN_API', async () => {
    const row = await ticketRow(await ticketIdByTitle('印表機一直卡紙'));
    const res = await api()
      .put(`/api/admin/tickets/${row.id}`)
      .set(bearer(t.admin))
      .send({ ...(await editBody(row, {})), assignee_id: await userId('hua') });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('USE_ASSIGN_API');
    expect(await ticketRow(row.id)).toEqual(row);
  });

  it('緊急程度、狀態不合法或分類不存在 → 400', async () => {
    const row = await ticketRow(await ticketIdByTitle('印表機一直卡紙'));
    for (const changes of [{ priority: 'urgent' }, { status: 'done' }, { category_id: 99999 }, { description: ' ' }]) {
      const res = await api().put(`/api/admin/tickets/${row.id}`).set(bearer(t.admin)).send(await editBody(row, changes));
      expect(res.status, JSON.stringify(changes)).toBe(400);
    }
    expect(await ticketRow(row.id)).toEqual(row);
  });
});

// ---------------------------------------------------------------- US4
describe('US4 刪除工單（DELETE /api/admin/tickets/:id）', () => {
  it('AC4.2 刪除已指派的工單：三種角色清單都看不到、詳情都回 404、資料庫仍存在且 deleted_at 有值', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙'); // 小美的、指派給小明
    const res = await api().delete(`/api/admin/tickets/${id}`).set(bearer(t.admin));
    expect(res.status).toBe(204);

    const adminList = await api().get('/api/admin/tickets?page_size=100').set(bearer(t.admin));
    const reporterList = await api().get('/api/tickets/reported?page_size=100').set(bearer(t.mei));
    const assigneeList = await api().get('/api/tickets/assigned?page_size=100').set(bearer(t.ming));
    for (const list of [adminList, reporterList, assigneeList]) {
      expect(list.body.items.map((i) => i.id)).not.toContain(id);
    }
    for (const who of ['admin', 'mei', 'ming']) {
      expect((await api().get(`/api/tickets/${id}`).set(bearer(t[who]))).status, who).toBe(404);
    }

    const row = await ticketRow(id);
    expect(row).toBeDefined();
    expect(row.deleted_at).not.toBeNull();
    expect(row.deleted_by).toBe(await userId('admin'));
  });

  it('已刪除的工單不能再刪、不能指派、不能編輯、不能留言 → 404', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙');
    expect((await api().delete(`/api/admin/tickets/${id}`).set(bearer(t.admin))).status).toBe(404);
    expect(
      (await api().patch(`/api/admin/tickets/${id}/assignee`).set(bearer(t.admin)).send({ assignee_id: await userId('hua'), reason: 'x' })).status,
    ).toBe(404);
    expect((await api().post(`/api/tickets/${id}/comments`).set(bearer(t.mei)).send({ content: 'x' })).status).toBe(404);
  });

  it('未指派數量不含已刪除的工單', async () => {
    const before = (await api().get('/api/admin/tickets').set(bearer(t.admin))).body.unassigned_count;
    const created = await createTicketAs(t.mei, { title: '刪除後不算' });
    expect((await api().get('/api/admin/tickets').set(bearer(t.admin))).body.unassigned_count).toBe(before + 1);
    await api().delete(`/api/admin/tickets/${created.body.id}`).set(bearer(t.admin));
    expect((await api().get('/api/admin/tickets').set(bearer(t.admin))).body.unassigned_count).toBe(before);
  });
});

// ---------------------------------------------------------------- US5
describe('US5 帳號管理', () => {
  let testUserId;
  let tokenBeforeDisable;

  it('AC5.1 新增帳號 test01（處理者）：可以登入、角色是 assignee、admin API 回 403、密碼以 $2b$ 雜湊', async () => {
    const res = await api()
      .post('/api/admin/users')
      .set(bearer(t.admin))
      .send({ username: 'test01', display_name: '測試處理者', password: 'Test1234', role: 'assignee' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ username: 'test01', role: 'assignee', is_active: true });
    expect(res.body).not.toHaveProperty('password_hash');
    testUserId = res.body.id;

    tokenBeforeDisable = await loginAs('test01', 'Test1234');
    const me = await api().get('/api/auth/me').set(bearer(tokenBeforeDisable));
    expect(me.body.user.role).toBe('assignee');
    expect((await api().get('/api/admin/tickets').set(bearer(tokenBeforeDisable))).status).toBe(403);

    const rows = await query('SELECT password_hash FROM users WHERE id = ?', [testUserId]);
    expect(rows[0].password_hash).toMatch(/^\$2b\$/);
    expect(rows[0].password_hash).not.toContain('Test1234');
  });

  it('AC5.2 停用 test01：登入回 401「帳號已停用」，停用前取得的 token 下一次請求回 401', async () => {
    const res = await api().patch(`/api/admin/users/${testUserId}`).set(bearer(t.admin)).send({ is_active: false });
    expect(res.status).toBe(200);
    expect(res.body.is_active).toBe(false);

    const login = await api().post('/api/auth/login').send({ username: 'test01', password: 'Test1234' });
    expect(login.status).toBe(401);
    expect(login.body.error.message).toBe('帳號已停用');

    const next = await api().get('/api/tickets/assigned').set(bearer(tokenBeforeDisable));
    expect(next.status).toBe(401);
    expect(next.body.error.code).toBe('ACCOUNT_DISABLED');
  });

  it('重新啟用後可以登入；可修改顯示名稱、角色、重設密碼', async () => {
    const res = await api()
      .patch(`/api/admin/users/${testUserId}`)
      .set(bearer(t.admin))
      .send({ is_active: true, display_name: '改名後', role: 'reporter', password: 'NewPass99' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ display_name: '改名後', role: 'reporter', is_active: true });
    const token = await loginAs('test01', 'NewPass99');
    expect((await api().get('/api/auth/me').set(bearer(token))).body.user.role).toBe('reporter');
    const oldPw = await api().post('/api/auth/login').send({ username: 'test01', password: 'Test1234' });
    expect(oldPw.status).toBe(401);
  });

  it('X-6 重複的 username（不分大小寫）→ 409「帳號已存在」', async () => {
    for (const username of ['ming', 'MING']) {
      const res = await api()
        .post('/api/admin/users')
        .set(bearer(t.admin))
        .send({ username, display_name: '重複', password: 'Pass1234', role: 'reporter' });
      expect(res.status, username).toBe(409);
      expect(res.body.error.message).toBe('帳號已存在');
    }
  });

  it('欄位驗證：帳號格式、密碼 8–72 字元、角色', async () => {
    const base = { username: 'valid_name', display_name: '名稱', password: 'Pass1234', role: 'reporter' };
    const bad = [
      { username: 'ab' },
      { username: 'has space' },
      { username: '中文帳號' },
      { password: 'short' },
      { password: 'x'.repeat(73) },
      { password: '密'.repeat(25) }, // 25 chars but 75 bytes
      { role: 'superuser' },
      { display_name: '  ' },
    ];
    for (const changes of bad) {
      const res = await api().post('/api/admin/users').set(bearer(t.admin)).send({ ...base, ...changes });
      expect(res.status, JSON.stringify(changes)).toBe(400);
    }
  });

  it('列表不含 password_hash，可用 role、is_active 篩選', async () => {
    const res = await api().get('/api/admin/users?role=assignee&is_active=true').set(bearer(t.admin));
    expect(res.status).toBe(200);
    expect(res.body.map((u) => u.username)).toEqual(['ming', 'hua']);
    expect(JSON.stringify(res.body)).not.toContain('password_hash');
  });

  it('X-4 唯一的 admin 停用自己 → 400「至少需保留一位管理者」', async () => {
    const adminId = await userId('admin');
    const res = await api().patch(`/api/admin/users/${adminId}`).set(bearer(t.admin)).send({ is_active: false });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('至少需保留一位管理者');

    const role = await api().patch(`/api/admin/users/${adminId}`).set(bearer(t.admin)).send({ role: 'reporter' });
    expect(role.status).toBe(400);
    expect((await query('SELECT role, is_active FROM users WHERE id = ?', [adminId]))[0]).toEqual({ role: 'admin', is_active: 1 });
  });

  it('有第二位管理者時，也不能停用自己或改自己的角色；但可以停用另一位管理者', async () => {
    const second = await api()
      .post('/api/admin/users')
      .set(bearer(t.admin))
      .send({ username: 'admin2', display_name: '第二管理者', password: 'Admin5678', role: 'admin' });
    const adminId = await userId('admin');
    expect((await api().patch(`/api/admin/users/${adminId}`).set(bearer(t.admin)).send({ is_active: false })).status).toBe(400);
    expect((await api().patch(`/api/admin/users/${second.body.id}`).set(bearer(t.admin)).send({ is_active: false })).status).toBe(200);
  });

  it('處理者還有未結工單時不能改角色 → 400', async () => {
    const res = await api().patch(`/api/admin/users/${await userId('ming')}`).set(bearer(t.admin)).send({ role: 'reporter' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('ASSIGNEE_HAS_OPEN_TICKETS');
  });

  it('不允許的欄位（例如 username、password_hash）→ 400', async () => {
    const id = await userId('jie');
    for (const body of [{ username: 'hacker' }, { password_hash: 'x' }]) {
      expect((await api().patch(`/api/admin/users/${id}`).set(bearer(t.admin)).send(body)).status).toBe(400);
    }
  });
});

// ---------------------------------------------------------------- US6
describe('US6 分類管理', () => {
  let networkId;

  it('AC6.1 新增「網路問題」：GET /api/categories 出現這筆', async () => {
    const before = await api().get('/api/categories').set(bearer(t.mei));
    expect(before.body.map((c) => c.name)).not.toContain('網路問題');

    const res = await api().post('/api/admin/categories').set(bearer(t.admin)).send({ name: '網路問題' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: '網路問題', is_active: true });
    networkId = res.body.id;

    const after = await api().get('/api/categories').set(bearer(t.mei));
    expect(after.body).toContainEqual({ id: networkId, name: '網路問題' });
  });

  it('AC6.2 回報者建一張「網路問題」工單，admin 改名為「網路連線」後，舊工單詳情顯示「網路連線」', async () => {
    const created = await createTicketAs(t.mei, { title: 'Wi-Fi 一直斷線', category_id: networkId });
    expect(created.status).toBe(201);
    expect(created.body.category.name).toBe('網路問題');

    const rename = await api().patch(`/api/admin/categories/${networkId}`).set(bearer(t.admin)).send({ name: '網路連線' });
    expect(rename.status).toBe(200);
    expect(rename.body.name).toBe('網路連線');

    const detail = await api().get(`/api/tickets/${created.body.id}`).set(bearer(t.mei));
    expect(detail.body.category.name).toBe('網路連線');
  });

  it('X-6 重複的分類名稱（新增或改名）→ 409「名稱已存在」', async () => {
    const dupCreate = await api().post('/api/admin/categories').set(bearer(t.admin)).send({ name: '硬體問題' });
    expect(dupCreate.status).toBe(409);
    expect(dupCreate.body.error.message).toBe('名稱已存在');
    const dupRename = await api().patch(`/api/admin/categories/${networkId}`).set(bearer(t.admin)).send({ name: '軟體問題' });
    expect(dupRename.status).toBe(409);
  });

  it('管理者清單包含停用的分類；停用後不出現在建單下拉選單', async () => {
    await api().patch(`/api/admin/categories/${networkId}`).set(bearer(t.admin)).send({ is_active: false });
    const adminList = await api().get('/api/admin/categories').set(bearer(t.admin));
    expect(adminList.body.find((c) => c.id === networkId)).toMatchObject({ is_active: false });
    const publicList = await api().get('/api/categories').set(bearer(t.mei));
    expect(publicList.body.map((c) => c.id)).not.toContain(networkId);
  });

  it('名稱空白或超過 50 字 → 400', async () => {
    for (const name of ['', '   ', 'x'.repeat(51)]) {
      expect((await api().post('/api/admin/categories').set(bearer(t.admin)).send({ name })).status).toBe(400);
    }
  });
});
