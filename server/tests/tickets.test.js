import { beforeAll, describe, expect, it } from 'vitest';
import { query } from '../src/db.js';
import {
  api,
  bearer,
  categoryId,
  createTicketAs,
  FILES,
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

describe('共用下拉資料（SPEC 6.1）', () => {
  it('T6.3 GET /api/categories 回傳啟用中的分類', async () => {
    const res = await api().get('/api/categories').set(bearer(t.mei));
    expect(res.status).toBe(200);
    expect(res.body.map((c) => c.name)).toEqual(['硬體問題', '軟體問題', '帳號問題']);
    expect(res.body[0]).toEqual({ id: expect.any(Number), name: '硬體問題' });
  });

  it('停用的分類不出現在 /api/categories', async () => {
    await query("UPDATE categories SET is_active = 0 WHERE name = '帳號問題'");
    try {
      const res = await api().get('/api/categories').set(bearer(t.mei));
      expect(res.body.map((c) => c.name)).not.toContain('帳號問題');
    } finally {
      await query("UPDATE categories SET is_active = 1 WHERE name = '帳號問題'");
    }
  });

  it('GET /api/assignees 回傳啟用中的處理者與未結工單數（只算 assigned、in_progress）', async () => {
    const res = await api().get('/api/assignees').set(bearer(t.mei));
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { id: await userId('ming'), display_name: '小明', open_ticket_count: 2 },
      { id: await userId('hua'), display_name: '小華', open_ticket_count: 2 },
    ]);
  });

  it('未登入不能取得下拉資料', async () => {
    expect((await api().get('/api/categories')).status).toBe(401);
    expect((await api().get('/api/assignees')).status).toBe(401);
  });
});

describe('建立工單（POST /api/tickets）', () => {
  it('沒選處理者 → 未指派', async () => {
    const res = await createTicketAs(t.mei, { title: '鍵盤按鍵失靈' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ title: '鍵盤按鍵失靈', status: 'unassigned', assignee: null });
    expect(res.body.reporter.display_name).toBe('小美');
    expect(res.body.category.name).toBe('硬體問題');
  });

  it('有選處理者 → 已指派，處理者清單出現這張工單', async () => {
    const res = await createTicketAs(t.mei, { title: '滑鼠沒反應', assignee_id: await userId('hua') });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('assigned');
    expect(res.body.assignee.display_name).toBe('小華');

    const list = await api().get('/api/tickets/assigned').set(bearer(t.hua));
    expect(list.body.items.map((i) => i.id)).toContain(res.body.id);
  });

  it('X-1 處理者選了回報者或停用的帳號 → 400 INVALID_ASSIGNEE，不建立工單', async () => {
    const before = (await query('SELECT COUNT(*) n FROM tickets'))[0].n;
    for (const assignee of ['jie', 'admin']) {
      const res = await createTicketAs(t.mei, { assignee_id: await userId(assignee) });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_ASSIGNEE');
    }
    await query("UPDATE users SET is_active = 0 WHERE username = 'hua'");
    try {
      const res = await createTicketAs(t.mei, { assignee_id: await userId('hua') });
      expect(res.body.error.code).toBe('INVALID_ASSIGNEE');
    } finally {
      await query("UPDATE users SET is_active = 1 WHERE username = 'hua'");
    }
    expect((await query('SELECT COUNT(*) n FROM tickets'))[0].n).toBe(before);
  });

  it('標題空白（含只有空白字元）→ 400「標題不能空白」', async () => {
    for (const title of ['', '   ']) {
      const res = await createTicketAs(t.mei, { title });
      expect(res.status).toBe(400);
      expect(res.body.error.message).toBe('標題不能空白');
      expect(res.body.error.fields.title).toBe('標題不能空白');
    }
  });

  it('標題超過 100 字、描述空白、緊急程度不合法、分類不存在 → 400', async () => {
    const cases = [
      { title: 'x'.repeat(101) },
      { description: '  ' },
      { priority: 'urgent' },
      { category_id: '99999' },
      { category_id: 'abc' },
    ];
    for (const fields of cases) {
      const res = await createTicketAs(t.mei, fields);
      expect(res.status, JSON.stringify(fields)).toBe(400);
    }
  });

  it('只有回報者能建單：處理者、管理者 → 403', async () => {
    expect((await createTicketAs(t.ming)).status).toBe(403);
    expect((await createTicketAs(t.admin)).status).toBe(403);
  });
});

describe('附件（SPEC 5.7）', () => {
  it('可上傳 PNG、TXT、PDF，中文檔名保留，檔案以隨機名稱存放', async () => {
    const res = await createTicketAs(t.mei, { title: '附件測試' }, [FILES.png, FILES.txt, FILES.pdf]);
    expect(res.status).toBe(201);
    expect(res.body.attachments.map((a) => a.original_name)).toEqual(['截圖.png', 'log.txt', 'report.pdf']);
    const stored = await query('SELECT stored_name FROM ticket_attachments WHERE ticket_id = ?', [res.body.id]);
    for (const s of stored) expect(s.stored_name).toMatch(/^[0-9a-f-]{36}\.(png|txt|pdf)$/);
  });

  it('不允許的類型、副檔名與 MIME 不符、內容與類型不符 → 400，不建立工單', async () => {
    const before = (await query('SELECT COUNT(*) n FROM tickets'))[0].n;
    const bad = [
      { name: 'virus.exe', type: 'application/octet-stream', buffer: Buffer.from('MZ') },
      { name: 'fake.png', type: 'text/plain', buffer: FILES.png.buffer },
      { name: 'fake.png', type: 'image/png', buffer: Buffer.from('not really a png') },
      { name: 'binary.txt', type: 'text/plain', buffer: Buffer.from([0x4d, 0x5a, 0x00, 0x01]) },
    ];
    for (const file of bad) {
      const res = await createTicketAs(t.mei, {}, [file]);
      expect(res.status, file.name).toBe(400);
      expect(res.body.error.code).toBe('INVALID_FILE_TYPE');
    }
    expect((await query('SELECT COUNT(*) n FROM tickets'))[0].n).toBe(before);
  });

  it('單檔超過 5 MB → 400', async () => {
    const big = { name: 'big.txt', type: 'text/plain', buffer: Buffer.alloc(5 * 1024 * 1024 + 1, 0x61) };
    const res = await createTicketAs(t.mei, {}, [big]);
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('每個檔案不能超過 5 MB');
  });

  it('超過 5 個檔案 → 400', async () => {
    const res = await createTicketAs(t.mei, {}, Array(6).fill(FILES.txt));
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('最多只能上傳 5 個檔案');
  });

  it('下載附件要和詳情一樣的權限：回報者本人、被指派的處理者、管理者可以；其他人 403', async () => {
    const created = await createTicketAs(t.mei, { title: '下載測試', assignee_id: await userId('ming') }, [FILES.txt]);
    const url = `/api/tickets/${created.body.id}/attachments/${created.body.attachments[0].id}`;

    for (const who of ['mei', 'ming', 'admin']) {
      const res = await api().get(url).set(bearer(t[who]));
      expect(res.status, who).toBe(200);
      expect(res.headers['content-disposition']).toMatch(/^attachment;/);
      expect(res.headers['content-type']).toMatch(/^text\/plain/);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.text).toBe('錯誤訊息：timeout\n');
    }
    for (const who of ['jie', 'hua']) {
      expect((await api().get(url).set(bearer(t[who]))).status, who).toBe(403);
    }
    expect((await api().get(url)).status).toBe(401);
  });

  it('附件編號不屬於這張工單 → 404', async () => {
    const a = await createTicketAs(t.mei, { title: '附件 A' }, [FILES.txt]);
    const b = await createTicketAs(t.mei, { title: '附件 B' });
    const res = await api()
      .get(`/api/tickets/${b.body.id}/attachments/${a.body.attachments[0].id}`)
      .set(bearer(t.mei));
    expect(res.status).toBe(404);
  });
});

describe('清單（SPEC 6.2）', () => {
  it('回報者只看到自己建立的工單，含分頁資訊', async () => {
    const res = await api().get('/api/tickets/reported?page_size=100').set(bearer(t.jie));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ page: 1, page_size: 100 });
    expect(res.body.items.length).toBe(res.body.total);
    expect(res.body.items.every((i) => i.reporter.display_name === '小傑')).toBe(true);
    expect(res.body.items.map((i) => i.title)).toContain('報表系統匯出 Excel 時出現錯誤');
  });

  it('分頁：page_size=2 只回 2 筆，page 超過範圍回空陣列', async () => {
    const p1 = await api().get('/api/tickets/reported?page=1&page_size=2').set(bearer(t.mei));
    expect(p1.body.items).toHaveLength(2);
    const far = await api().get('/api/tickets/reported?page=999&page_size=2').set(bearer(t.mei));
    expect(far.body.items).toEqual([]);
    expect(far.body.total).toBe(p1.body.total);
  });

  it('page_size 超過 100 → 400', async () => {
    const res = await api().get('/api/tickets/reported?page_size=101').set(bearer(t.mei));
    expect(res.status).toBe(400);
  });

  it('處理者只看到指派給自己的工單，可用 status 篩選', async () => {
    const all = await api().get('/api/tickets/assigned?page_size=100').set(bearer(t.ming));
    expect(all.body.items.every((i) => i.assignee.display_name === '小明')).toBe(true);

    const inProgress = await api().get('/api/tickets/assigned?status=in_progress').set(bearer(t.ming));
    expect(inProgress.body.items.map((i) => i.title)).toEqual(['忘記密碼無法登入請假系統']);
  });

  it('角色不符的清單 → 403', async () => {
    expect((await api().get('/api/tickets/reported').set(bearer(t.ming))).status).toBe(403);
    expect((await api().get('/api/tickets/assigned').set(bearer(t.mei))).status).toBe(403);
  });

  it('T4.3 已刪除的工單不出現在回報者、處理者清單，詳情回 404', async () => {
    const created = await createTicketAs(t.mei, { title: '即將刪除', assignee_id: await userId('ming') });
    const id = created.body.id;
    await query('UPDATE tickets SET deleted_at = NOW(), deleted_by = ? WHERE id = ?', [await userId('admin'), id]);

    const reported = await api().get('/api/tickets/reported?page_size=100').set(bearer(t.mei));
    expect(reported.body.items.map((i) => i.id)).not.toContain(id);
    const assigned = await api().get('/api/tickets/assigned?page_size=100').set(bearer(t.ming));
    expect(assigned.body.items.map((i) => i.id)).not.toContain(id);
    for (const who of ['mei', 'ming', 'admin']) {
      expect((await api().get(`/api/tickets/${id}`).set(bearer(t[who]))).status, who).toBe(404);
    }
  });
});

describe('工單詳情（GET /api/tickets/:id）', () => {
  it('包含分類名稱、回報者、處理者、留言、改派紀錄', async () => {
    const id = await ticketIdByTitle('忘記密碼無法登入請假系統');
    const res = await api().get(`/api/tickets/${id}`).set(bearer(t.jie));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: 'in_progress',
      category: { name: '帳號問題' },
      reporter: { display_name: '小傑' },
      assignee: { display_name: '小明' },
    });
    expect(res.body.comments.map((c) => c.author.display_name)).toEqual(['小傑', '小明']);

    const reassigned = await ticketIdByTitle('電子郵件無法寄出附件');
    const detail = await api().get(`/api/tickets/${reassigned}`).set(bearer(t.jie));
    expect(detail.body.reassign_logs).toEqual([
      expect.objectContaining({
        reason: '小明本週請假',
        from_assignee: expect.objectContaining({ display_name: '小明' }),
        to_assignee: expect.objectContaining({ display_name: '小華' }),
        operated_by: expect.objectContaining({ display_name: '系統管理者' }),
      }),
    ]);
  });

  it('X-3 回報者查看別人的工單詳情 → 403', async () => {
    const id = await ticketIdByTitle('報表系統匯出 Excel 時出現錯誤'); // 小傑的
    const res = await api().get(`/api/tickets/${id}`).set(bearer(t.mei));
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('權限不足');
  });

  it('處理者看不是指派給自己的工單 → 403；管理者可以看全部', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙'); // 指派給小明
    expect((await api().get(`/api/tickets/${id}`).set(bearer(t.hua))).status).toBe(403);
    expect((await api().get(`/api/tickets/${id}`).set(bearer(t.admin))).status).toBe(200);
  });

  it('不存在或格式錯誤的編號 → 404', async () => {
    expect((await api().get('/api/tickets/999999').set(bearer(t.admin))).status).toBe(404);
    expect((await api().get('/api/tickets/abc').set(bearer(t.admin))).status).toBe(404);
  });
});

describe('回報者編輯自己的工單（SPEC 5.3）', () => {
  it('可以修改標題、描述、緊急程度、分類', async () => {
    const created = await createTicketAs(t.mei, { title: '原標題', priority: 'low' });
    const res = await api()
      .patch(`/api/tickets/${created.body.id}`)
      .set(bearer(t.mei))
      .send({ title: '新標題', description: '新描述', priority: 'high', category_id: await categoryId('軟體問題') });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ title: '新標題', description: '新描述', priority: 'high', category: { name: '軟體問題' } });
  });

  it('未指派時可以選處理者，狀態變成已指派', async () => {
    const created = await createTicketAs(t.mei, { title: '稍後指派' });
    const res = await api()
      .patch(`/api/tickets/${created.body.id}`)
      .set(bearer(t.mei))
      .send({ assignee_id: await userId('ming') });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'assigned', assignee: { display_name: '小明' } });
  });

  it('已有處理者時不能再改處理者 → 400，資料不變', async () => {
    const created = await createTicketAs(t.mei, { title: '已指派', assignee_id: await userId('ming') });
    const res = await api()
      .patch(`/api/tickets/${created.body.id}`)
      .set(bearer(t.mei))
      .send({ title: '偷改標題', assignee_id: await userId('hua') });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('ASSIGNEE_LOCKED');
    const row = await ticketRow(created.body.id);
    expect(row.title).toBe('已指派');
    expect(row.assignee_id).toBe(await userId('ming'));
  });

  it('驗證失敗時資料庫完全不變', async () => {
    const created = await createTicketAs(t.mei, { title: '不會被改' });
    const before = await ticketRow(created.body.id);
    const res = await api()
      .patch(`/api/tickets/${created.body.id}`)
      .set(bearer(t.mei))
      .send({ title: '   ', priority: 'high' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('標題不能空白');
    expect(await ticketRow(created.body.id)).toEqual(before);
  });

  it('不能編輯別人的工單 → 403；已關閉的工單 → 400', async () => {
    const others = await ticketIdByTitle('報表系統匯出 Excel 時出現錯誤');
    expect((await api().patch(`/api/tickets/${others}`).set(bearer(t.mei)).send({ title: 'x' })).status).toBe(403);

    const closed = await ticketIdByTitle('瀏覽器開啟內部網站很慢'); // 小美的、已關閉
    const res = await api().patch(`/api/tickets/${closed}`).set(bearer(t.mei)).send({ title: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('TICKET_CLOSED');
  });

  it('處理者、管理者不能用回報者的編輯 API → 403', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙');
    expect((await api().patch(`/api/tickets/${id}`).set(bearer(t.ming)).send({ title: 'x' })).status).toBe(403);
    expect((await api().patch(`/api/tickets/${id}`).set(bearer(t.admin)).send({ title: 'x' })).status).toBe(403);
  });
});

describe('狀態流轉（SPEC 5.1、D4）', () => {
  it('階段1 完成條件：建單 → 指派 → 處理中 → 已解決 → 已關閉', async () => {
    const created = await createTicketAs(t.jie, { title: '完整流程' });
    const id = created.body.id;
    expect(created.body.status).toBe('unassigned');

    const assigned = await api().patch(`/api/tickets/${id}`).set(bearer(t.jie)).send({ assignee_id: await userId('hua') });
    expect(assigned.body.status).toBe('assigned');

    for (const status of ['in_progress', 'resolved', 'closed']) {
      const res = await api().patch(`/api/tickets/${id}/status`).set(bearer(t.hua)).send({ status });
      expect(res.status, status).toBe(200);
      expect(res.body.status).toBe(status);
      // 回報者同步看到狀態變化
      const seen = await api().get(`/api/tickets/${id}`).set(bearer(t.jie));
      expect(seen.body.status).toBe(status);
    }
  });

  it('X-2 處理者把 assigned 直接改成 closed → 400 INVALID_STATUS_TRANSITION', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙'); // assigned, 小明
    const res = await api().patch(`/api/tickets/${id}/status`).set(bearer(t.ming)).send({ status: 'closed' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
    expect((await ticketRow(id)).status).toBe('assigned');
  });

  it('不能倒退、不能改回未指派、不合法的狀態代碼 → 400', async () => {
    const id = await ticketIdByTitle('忘記密碼無法登入請假系統'); // in_progress, 小明
    for (const status of ['assigned', 'unassigned', 'in_progress']) {
      const res = await api().patch(`/api/tickets/${id}/status`).set(bearer(t.ming)).send({ status });
      expect(res.status, status).toBe(400);
    }
    const bad = await api().patch(`/api/tickets/${id}/status`).set(bearer(t.ming)).send({ status: 'done' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('處理者不能改不是指派給自己的工單 → 403；回報者不能改狀態 → 403', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙'); // 小明的
    expect((await api().patch(`/api/tickets/${id}/status`).set(bearer(t.hua)).send({ status: 'in_progress' })).status).toBe(403);
    expect((await api().patch(`/api/tickets/${id}/status`).set(bearer(t.mei)).send({ status: 'in_progress' })).status).toBe(403);
  });

  it('管理者只能把已解決的工單關閉', async () => {
    const assignedId = await ticketIdByTitle('電子郵件無法寄出附件'); // assigned
    const res1 = await api().patch(`/api/tickets/${assignedId}/status`).set(bearer(t.admin)).send({ status: 'in_progress' });
    expect(res1.status).toBe(400);

    const resolvedId = await ticketIdByTitle('螢幕畫面閃爍'); // resolved
    const res2 = await api().patch(`/api/tickets/${resolvedId}/status`).set(bearer(t.admin)).send({ status: 'closed' });
    expect(res2.status).toBe(200);
    expect(res2.body.status).toBe('closed');
  });
});

describe('留言（SPEC 5.8）', () => {
  it('回報者本人、被指派的處理者、管理者都能留言', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙'); // 小美的、指派給小明
    for (const who of ['mei', 'ming', 'admin']) {
      const res = await api().post(`/api/tickets/${id}/comments`).set(bearer(t[who])).send({ content: `${who} 的留言` });
      expect(res.status, who).toBe(201);
      expect(res.body.content).toBe(`${who} 的留言`);
    }
    const detail = await api().get(`/api/tickets/${id}`).set(bearer(t.mei));
    expect(detail.body.comments.map((c) => c.content)).toEqual(['mei 的留言', 'ming 的留言', 'admin 的留言']);
  });

  it('看不到這張工單的人不能留言 → 403', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙');
    expect((await api().post(`/api/tickets/${id}/comments`).set(bearer(t.jie)).send({ content: 'x' })).status).toBe(403);
    expect((await api().post(`/api/tickets/${id}/comments`).set(bearer(t.hua)).send({ content: 'x' })).status).toBe(403);
  });

  it('內容空白或超過 2000 字 → 400', async () => {
    const id = await ticketIdByTitle('印表機一直卡紙');
    for (const content of ['', '   ', 'x'.repeat(2001)]) {
      const res = await api().post(`/api/tickets/${id}/comments`).set(bearer(t.mei)).send({ content });
      expect(res.status).toBe(400);
    }
  });
});
