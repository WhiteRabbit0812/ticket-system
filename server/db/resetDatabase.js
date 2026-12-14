import { mkdir, readdir, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcrypt';
import mysql from 'mysql2/promise';
import { config } from '../src/config.js';

const TABLES_IN_DROP_ORDER = [
  'ticket_attachments',
  'ticket_comments',
  'reassign_logs',
  'tickets',
  'categories',
  'users',
];

// Seed accounts (SPEC 8). Development / demo only — change passwords in production.
const USERS = [
  { username: 'admin', display_name: '系統管理者', role: 'admin', password: 'Admin1234' },
  { username: 'ming', display_name: '小明', role: 'assignee', password: 'Pass1234' },
  { username: 'hua', display_name: '小華', role: 'assignee', password: 'Pass1234' },
  { username: 'mei', display_name: '小美', role: 'reporter', password: 'Pass1234' },
  { username: 'jie', display_name: '小傑', role: 'reporter', password: 'Pass1234' },
];

// 「網路問題」is intentionally absent: AC6.1 creates it.
const CATEGORIES = ['硬體問題', '軟體問題', '帳號問題'];

// 10 tickets, 3 unassigned (AC1.1); the rest spread over every status, priority and category.
// assignee / reporter are usernames; category is the name.
const TICKETS = [
  { title: '會議室投影機無法開機', description: '三樓會議室的投影機按電源沒有反應，指示燈也不亮。', priority: 'high', category: '硬體問題', status: 'unassigned', reporter: 'mei', assignee: null },
  { title: '報表系統匯出 Excel 時出現錯誤', description: '在月報頁面按「匯出」後跳出錯誤訊息，檔案沒有下載。', priority: 'medium', category: '軟體問題', status: 'unassigned', reporter: 'jie', assignee: null },
  { title: '新進同仁需要開通系統帳號', description: '下週一有新同事報到，需要開通內部系統帳號。', priority: 'low', category: '帳號問題', status: 'unassigned', reporter: 'mei', assignee: null },
  { title: '印表機一直卡紙', description: '二樓影印區的印表機每印幾張就卡紙。', priority: 'medium', category: '硬體問題', status: 'assigned', reporter: 'mei', assignee: 'ming' },
  { title: '電子郵件無法寄出附件', description: '附件超過 2 MB 就寄不出去，顯示逾時。', priority: 'high', category: '軟體問題', status: 'assigned', reporter: 'jie', assignee: 'hua' },
  { title: '忘記密碼無法登入請假系統', description: '試了三次密碼都錯，帳號被鎖住了。', priority: 'high', category: '帳號問題', status: 'in_progress', reporter: 'jie', assignee: 'ming' },
  { title: '文書軟體一直跳出授權提示', description: '每次開啟文件都會跳出授權即將到期的視窗。', priority: 'low', category: '軟體問題', status: 'in_progress', reporter: 'mei', assignee: 'hua' },
  { title: '螢幕畫面閃爍', description: '外接螢幕每隔幾分鐘就會黑屏一下。', priority: 'medium', category: '硬體問題', status: 'resolved', reporter: 'mei', assignee: 'ming' },
  { title: '共用資料夾權限不足', description: '無法存取部門共用資料夾，顯示沒有權限。', priority: 'low', category: '帳號問題', status: 'closed', reporter: 'jie', assignee: 'hua' },
  { title: '瀏覽器開啟內部網站很慢', description: '用瀏覽器開內部網站要等十幾秒才載入完成。', priority: 'medium', category: '軟體問題', status: 'closed', reporter: 'mei', assignee: 'ming' },
];

// Reassign history: ticket #5 was first given to 小明, then reassigned to 小華.
const REASSIGN_LOGS = [
  { ticket: 5, from: 'ming', to: 'hua', reason: '小明本週請假', operated_by: 'admin' },
];

const COMMENTS = [
  { ticket: 6, author: 'jie', content: '我今天早上 9 點左右開始無法登入。' },
  { ticket: 6, author: 'ming', content: '已確認帳號被鎖定，正在協助解鎖並重設密碼。' },
];

// bcrypt cost 12 is slow on purpose; tests reset the DB once per file, so hash each distinct password once per process.
const hashCache = new Map();
async function hashPassword(plain) {
  if (!hashCache.has(plain)) hashCache.set(plain, await bcrypt.hash(plain, config.bcryptCost));
  return hashCache.get(plain);
}

/** Delete stored attachment files: after a reset no ticket refers to them. Keeps .gitkeep. */
async function clearUploads() {
  await mkdir(config.uploadDir, { recursive: true });
  for (const name of await readdir(config.uploadDir)) {
    if (name !== '.gitkeep') await unlink(path.join(config.uploadDir, name)).catch(() => {});
  }
}

export const SEED_USERNAMES = USERS.map((u) => u.username);

/**
 * Drop every table, run schema.sql, insert seed data (SPEC 2 `db:reset`, SPEC 8).
 * Uses its own connection with multipleStatements enabled only for running schema.sql;
 * all inserts are parameterized.
 * `passwords` ({ username: password }) replaces the public seed passwords, for the live site (SPEC 15).
 */
export async function resetDatabase({ passwords = {} } = {}) {
  const conn = await mysql.createConnection({
    ...config.db,
    charset: 'utf8mb4',
    multipleStatements: true,
  });
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const table of TABLES_IN_DROP_ORDER) {
      await conn.query(`DROP TABLE IF EXISTS \`${table}\``);
    }
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');

    const schema = await readFile(path.resolve(import.meta.dirname, 'schema.sql'), 'utf8');
    await conn.query(schema);

    const userIds = {};
    for (const u of USERS) {
      const [res] = await conn.execute(
        'INSERT INTO users (username, password_hash, display_name, role) VALUES (?, ?, ?, ?)',
        [u.username, await hashPassword(passwords[u.username] ?? u.password), u.display_name, u.role],
      );
      userIds[u.username] = res.insertId;
    }

    const categoryIds = {};
    for (const name of CATEGORIES) {
      const [res] = await conn.execute('INSERT INTO categories (name) VALUES (?)', [name]);
      categoryIds[name] = res.insertId;
    }

    // Stagger created_at so list ordering is stable and realistic.
    for (const [i, t] of TICKETS.entries()) {
      const daysAgo = TICKETS.length - i;
      await conn.execute(
        `INSERT INTO tickets (title, description, priority, category_id, status, reporter_id, assignee_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW() - INTERVAL ? DAY, NOW() - INTERVAL ? HOUR)`,
        [
          t.title,
          t.description,
          t.priority,
          categoryIds[t.category],
          t.status,
          userIds[t.reporter],
          t.assignee ? userIds[t.assignee] : null,
          daysAgo,
          daysAgo * 12,
        ],
      );
    }

    for (const r of REASSIGN_LOGS) {
      await conn.execute(
        `INSERT INTO reassign_logs (ticket_id, from_assignee_id, to_assignee_id, reason, operated_by, created_at)
         VALUES (?, ?, ?, ?, ?, NOW() - INTERVAL 1 DAY)`,
        [r.ticket, userIds[r.from], userIds[r.to], r.reason, userIds[r.operated_by]],
      );
    }

    for (const c of COMMENTS) {
      await conn.execute('INSERT INTO ticket_comments (ticket_id, author_id, content) VALUES (?, ?, ?)', [
        c.ticket,
        userIds[c.author],
        c.content,
      ]);
    }
  } finally {
    await conn.end();
  }
  await clearUploads();
}
