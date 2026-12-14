// `npm run live:init` — fill the live database (server/.env.live) with the demo data (SPEC 8),
// but give every account a new random password instead of the public seed passwords (SPEC 15).
// The passwords are written to server/live-credentials.txt (git-ignored) and never printed.
// Refuses to run when the live database already has users, unless --force is given,
// because it deletes everything in it.
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

process.env.ENV_FILE ??= '.env.live';
const { config } = await import('../src/config.js');
const { pool, query } = await import('../src/db.js');
const { resetDatabase, SEED_USERNAMES } = await import('./resetDatabase.js');

const force = process.argv.includes('--force');
const credentialsFile = path.resolve(import.meta.dirname, '..', 'live-credentials.txt');

// 15 random bytes → 20 base64url characters (~120 bits): not guessable, still typeable.
const newPassword = () => randomBytes(15).toString('base64url');

try {
  if (!config.db.database.endsWith('_live')) {
    throw new Error(`拒絕執行：資料庫「${config.db.database}」不是上線用的資料庫（名稱要以 _live 結尾）`);
  }
  const existing = await query("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'users'");
  if (Number(existing[0].n) > 0 && !force) {
    const users = await query('SELECT COUNT(*) AS n FROM users');
    if (Number(users[0].n) > 0) {
      throw new Error(`上線資料庫「${config.db.database}」已經有資料。這個指令會清空它；確定要重來請加上 --force`);
    }
  }

  const passwords = Object.fromEntries(SEED_USERNAMES.map((u) => [u, newPassword()]));
  await resetDatabase({ passwords });

  const lines = [
    '輕型工單系統（上線版）帳號密碼',
    `產生時間：${new Date().toLocaleString('zh-TW', { hour12: false })}`,
    '這個檔案不會進 git，請不要分享給不需要的人。',
    '',
    ...SEED_USERNAMES.map((u) => `${u.padEnd(8)}${passwords[u]}`),
    '',
  ];
  await writeFile(credentialsFile, lines.join('\n'), { encoding: 'utf8', mode: 0o600 });
  console.log(`上線資料庫「${config.db.database}」已建立示範資料。`);
  console.log(`帳號密碼已寫入 ${credentialsFile}`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
