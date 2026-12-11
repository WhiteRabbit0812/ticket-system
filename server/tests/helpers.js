import request from 'supertest';
import { app } from '../src/app.js';
import { query } from '../src/db.js';

export const api = () => request(app);

export const SEED_PASSWORDS = {
  admin: 'Admin1234',
  ming: 'Pass1234',
  hua: 'Pass1234',
  mei: 'Pass1234',
  jie: 'Pass1234',
};

/** Log in as a seed user (or any user with an explicit password) and return the token. */
export async function loginAs(username, password = SEED_PASSWORDS[username]) {
  const res = await api().post('/api/auth/login').send({ username, password });
  if (res.status !== 200) {
    throw new Error(`login as ${username} failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body.token;
}

export const bearer = (token) => ({ Authorization: `Bearer ${token}` });

/** id of a user by username (seed ids are not hard-coded in tests). */
export async function userId(username) {
  const rows = await query('SELECT id FROM users WHERE username = ?', [username]);
  return rows[0].id;
}

/** id of a category by name. */
export async function categoryId(name) {
  const rows = await query('SELECT id FROM categories WHERE name = ?', [name]);
  return rows[0].id;
}

/** id of a seed ticket by its exact title. */
export async function ticketIdByTitle(title) {
  const rows = await query('SELECT id FROM tickets WHERE title = ?', [title]);
  return rows[0].id;
}

/** The raw DB row of a ticket (including soft-deleted ones). */
export async function ticketRow(id) {
  const rows = await query('SELECT * FROM tickets WHERE id = ?', [id]);
  return rows[0];
}

/** Create a ticket as a reporter through the API; returns the response body. */
export async function createTicketAs(token, fields = {}, files = []) {
  const req = api().post('/api/tickets').set(bearer(token));
  const data = {
    title: '測試工單',
    description: '測試描述',
    priority: 'medium',
    category_id: String(await categoryId('硬體問題')),
    ...fields,
  };
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined && v !== null) req.field(k, String(v));
  }
  for (const f of files) req.attach('files', f.buffer, { filename: f.name, contentType: f.type });
  return req;
}

// Minimal valid file contents for upload tests.
export const FILES = {
  png: { name: '截圖.png', type: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]) },
  txt: { name: 'log.txt', type: 'text/plain', buffer: Buffer.from('錯誤訊息：timeout\n', 'utf8') },
  pdf: { name: 'report.pdf', type: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') },
};
