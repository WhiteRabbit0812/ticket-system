import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { query } from '../src/db.js';
import { api, bearer, loginAs, SEED_PASSWORDS } from './helpers.js';

describe('階段0 登入與身分驗證', () => {
  it.each([
    ['admin', 'admin', '系統管理者'],
    ['ming', 'assignee', '小明'],
    ['hua', 'assignee', '小華'],
    ['mei', 'reporter', '小美'],
    ['jie', 'reporter', '小傑'],
  ])('五個種子帳號都能登入：%s', async (username, role, displayName) => {
    const res = await api().post('/api/auth/login').send({ username, password: SEED_PASSWORDS[username] });
    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toEqual({ id: expect.any(Number), username, display_name: displayName, role });
    expect(JSON.stringify(res.body)).not.toContain('password_hash');
  });

  it('密碼錯誤或帳號不存在都回 401「帳號或密碼錯誤」', async () => {
    for (const body of [
      { username: 'mei', password: 'wrong-password' },
      { username: 'nobody', password: 'Pass1234' },
    ]) {
      const res = await api().post('/api/auth/login').send(body);
      expect(res.status).toBe(401);
      expect(res.body.error).toMatchObject({ code: 'INVALID_CREDENTIALS', message: '帳號或密碼錯誤' });
    }
  });

  it('沒有填帳號密碼回 400', async () => {
    const res = await api().post('/api/auth/login').send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('GET /auth/me 回傳目前登入者，且不含 password_hash', async () => {
    const token = await loginAs('mei');
    const res = await api().get('/api/auth/me').set(bearer(token));
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ username: 'mei', role: 'reporter' });
    expect(res.body.user).not.toHaveProperty('password_hash');
  });

  it('沒有 token、token 格式錯誤或簽章錯誤都回 401', async () => {
    const forged = jwt.sign({ sub: '1' }, 'not-the-real-secret');
    for (const headers of [{}, { Authorization: 'Bearer garbage' }, bearer(forged)]) {
      const res = await api().get('/api/auth/me').set(headers);
      expect(res.status).toBe(401);
    }
  });

  it('密碼以 bcrypt 儲存（$2b$ 開頭、cost 12）', async () => {
    const rows = await query('SELECT password_hash FROM users WHERE username = ?', ['mei']);
    expect(rows[0].password_hash).toMatch(/^\$2b\$12\$/);
  });

  it('T5.3 停用的帳號無法登入，已登入的 token 下一次請求也被擋', async () => {
    const token = await loginAs('jie');
    await query('UPDATE users SET is_active = 0 WHERE username = ?', ['jie']);
    try {
      const login = await api().post('/api/auth/login').send({ username: 'jie', password: 'Pass1234' });
      expect(login.status).toBe(401);
      expect(login.body.error).toMatchObject({ code: 'ACCOUNT_DISABLED', message: '帳號已停用' });

      const me = await api().get('/api/auth/me').set(bearer(token));
      expect(me.status).toBe(401);
      expect(me.body.error.code).toBe('ACCOUNT_DISABLED');
    } finally {
      await query('UPDATE users SET is_active = 1 WHERE username = ?', ['jie']);
    }
  });

  it('停用帳號輸入錯誤密碼時只回「帳號或密碼錯誤」，不透露帳號狀態', async () => {
    await query('UPDATE users SET is_active = 0 WHERE username = ?', ['jie']);
    try {
      const res = await api().post('/api/auth/login').send({ username: 'jie', password: 'wrong-password' });
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    } finally {
      await query('UPDATE users SET is_active = 1 WHERE username = ?', ['jie']);
    }
  });
});

describe('T1.3 管理者 API 權限檢查', () => {
  it('AC1.2 以 reporter 身分呼叫 GET /api/admin/tickets 回 403「權限不足」', async () => {
    const token = await loginAs('mei');
    const res = await api().get('/api/admin/tickets').set(bearer(token));
    expect(res.status).toBe(403);
    expect(res.body.error).toEqual({ code: 'FORBIDDEN', message: '權限不足' });
  });

  it('AC1.2 以 assignee 身分呼叫 admin API 也回 403', async () => {
    const token = await loginAs('ming');
    const res = await api().get('/api/admin/tickets').set(bearer(token));
    expect(res.status).toBe(403);
  });

  it('AC1.2 沒登入呼叫 admin API 回 401', async () => {
    const res = await api().get('/api/admin/tickets');
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('請先登入');
  });

  it('403 會寫一行 log（時間、使用者 id、方法、路徑）', async () => {
    const token = await loginAs('mei');
    const logs = [];
    const original = console.warn;
    console.warn = (...args) => logs.push(args.join(' '));
    try {
      await api().get('/api/admin/users').set(bearer(token));
    } finally {
      console.warn = original;
    }
    expect(logs.some((l) => /^\[403\] \S+ user=\d+ GET \/api\/admin\/users$/.test(l))).toBe(true);
  });
});

describe('錯誤格式', () => {
  it('不存在的 API 回 404 JSON', async () => {
    const res = await api().get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('JSON 格式錯誤回 400，不洩漏 stack trace', async () => {
    const res = await api()
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"username":');
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toMatch(/at .+\.js/);
  });
});
