// SPEC 9 security checklist, one automated check per item where an API test can prove it.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { config } from '../src/config.js';
import { query } from '../src/db.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { api, bearer, createTicketAs, FILES, loginAs, userId } from './helpers.js';

let admin;
let mei;
beforeAll(async () => {
  admin = await loginAs('admin');
  mei = await loginAs('mei');
});

const HASH_PATTERN = /password_hash|\$2[aby]\$/;

describe('SPEC 9 安全檢查清單', () => {
  it('SEC-1 每一個 /api/admin/* 路由沒登入回 401、非管理者回 403', async () => {
    const reporter = mei;
    const id = await userId('jie');
    const routes = [
      ['get', '/api/admin/tickets'],
      ['patch', '/api/admin/tickets/1/assignee'],
      ['put', '/api/admin/tickets/1'],
      ['delete', '/api/admin/tickets/1'],
      ['get', '/api/admin/users'],
      ['post', '/api/admin/users'],
      ['patch', `/api/admin/users/${id}`],
      ['get', '/api/admin/categories'],
      ['post', '/api/admin/categories'],
      ['patch', '/api/admin/categories/1'],
      ['get', '/api/admin/does-not-exist'], // unknown admin paths are still guarded
    ];
    for (const [method, url] of routes) {
      expect((await api()[method](url).send({})).status, `${method} ${url} 沒登入`).toBe(401);
      expect((await api()[method](url).set(bearer(reporter)).send({})).status, `${method} ${url} 回報者`).toBe(403);
    }
  });

  it('SEC-2 所有回傳使用者資料的 API 都不含 password_hash 或 bcrypt 雜湊', async () => {
    const login = await api().post('/api/auth/login').send({ username: 'admin', password: 'Admin1234' });
    const created = await api()
      .post('/api/admin/users')
      .set(bearer(admin))
      .send({ username: 'sec_user', display_name: '安全測試', password: 'Secure123', role: 'assignee' });
    const responses = [
      login,
      await api().get('/api/auth/me').set(bearer(admin)),
      await api().get('/api/admin/users').set(bearer(admin)),
      created,
      await api().patch(`/api/admin/users/${created.body.id}`).set(bearer(admin)).send({ password: 'Changed123' }),
      await api().get('/api/assignees').set(bearer(admin)),
      await api().get('/api/admin/tickets').set(bearer(admin)),
      await api().get('/api/tickets/6').set(bearer(admin)),
    ];
    for (const res of responses) {
      expect(res.status, res.req.path).toBeLessThan(300);
      expect(JSON.stringify(res.body), res.req.path).not.toMatch(HASH_PATTERN);
    }
  });

  it('SEC-3 管理者新增或重設的密碼也用 bcrypt cost 12', async () => {
    const rows = await query("SELECT password_hash FROM users WHERE username = 'sec_user'");
    expect(rows[0].password_hash).toMatch(/^\$2b\$12\$/);
  });

  it('SEC-4 JWT_SECRET 來自環境變數，不是寫死的值', () => {
    expect(config.jwtSecret).toBe(process.env.JWT_SECRET);
    expect(config.jwtSecret).toBeTruthy();
  });

  it('SEC-5 CORS 只允許 CLIENT_ORIGIN', async () => {
    const allowed = await api().get('/api/auth/me').set('Origin', config.clientOrigin);
    expect(allowed.headers['access-control-allow-origin']).toBe(config.clientOrigin);

    const evil = await api().options('/api/auth/login').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'POST');
    expect(evil.headers['access-control-allow-origin']).not.toBe('https://evil.example');
    expect(evil.headers['access-control-allow-origin']).not.toBe('*');
  });

  it('SEC-6 上傳的檔案以隨機名稱存放，資料庫不存原始路徑', async () => {
    const res = await createTicketAs(mei, { title: '上傳安全檢查' }, [{ ...FILES.txt, name: '../../etc/passwd.txt' }]);
    expect(res.status).toBe(201);
    const rows = await query('SELECT original_name, stored_name FROM ticket_attachments WHERE ticket_id = ?', [res.body.id]);
    expect(rows[0].stored_name).toMatch(/^[0-9a-f-]{36}\.txt$/);
    expect(rows[0].original_name).not.toContain('/');
    expect(rows[0].original_name).not.toContain('\\');
  });

  it('SEC-7 未預期錯誤回 500「系統發生錯誤」，不含 stack trace 或 SQL', async () => {
    const app = express();
    app.get('/boom', () => {
      const err = new Error("ER_PARSE_ERROR: You have an error in your SQL syntax near 'SELECT * FROM users'");
      err.sql = 'SELECT * FROM users';
      throw err;
    });
    app.use(errorHandler);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app).get('/boom');
    errors.mockRestore();
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: '系統發生錯誤' } });
    expect(res.text).not.toMatch(/SQL|SELECT|at \w+ \(|\.js:\d+/);
  });
});
