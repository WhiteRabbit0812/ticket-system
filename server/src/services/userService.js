// Account management (US5, T5.1–T5.3, SPEC 5.5). password_hash never leaves this module.
import bcrypt from 'bcrypt';
import { config } from '../config.js';
import { query, withTransaction } from '../db.js';
import { badRequest, conflict, notFound } from '../errors.js';

const PUBLIC_COLUMNS = 'id, username, display_name, role, is_active, created_at, updated_at';

function toPublic(row) {
  return { ...row, is_active: Boolean(row.is_active) };
}

export async function listUsers({ role, is_active }) {
  const conditions = [];
  const params = [];
  if (role) {
    conditions.push('role = ?');
    params.push(role);
  }
  if (is_active !== undefined) {
    conditions.push('is_active = ?');
    params.push(is_active ? 1 : 0);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = await query(`SELECT ${PUBLIC_COLUMNS} FROM users ${where} ORDER BY id`, params);
  return rows.map(toPublic);
}

async function getUser(id) {
  const rows = await query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ?`, [id]);
  if (!rows[0]) throw notFound('找不到這個帳號');
  return toPublic(rows[0]);
}

export async function createUser({ username, display_name, password, role }) {
  const hash = await bcrypt.hash(password, config.bcryptCost);
  try {
    const res = await query('INSERT INTO users (username, password_hash, display_name, role) VALUES (?, ?, ?, ?)', [
      username,
      hash,
      display_name,
      role,
    ]);
    return getUser(res.insertId);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw conflict('USERNAME_TAKEN', '帳號已存在', { username: '帳號已存在' });
    throw err;
  }
}

const LAST_ADMIN_MESSAGE = '至少需保留一位管理者';

/**
 * PATCH /admin/users/:id. Rules (SPEC 5.5 補充規則):
 * - an admin cannot disable themself or change their own role;
 * - at least one active admin must remain;
 * - an assignee with open tickets cannot stop being an assignee (tickets would point at a non-assignee).
 */
export async function updateUser(actor, userId, changes) {
  const passwordHash = changes.password ? await bcrypt.hash(changes.password, config.bcryptCost) : undefined;

  await withTransaction(async (conn) => {
    const [rows] = await conn.execute('SELECT id, role, is_active FROM users WHERE id = ? FOR UPDATE', [userId]);
    const user = rows[0];
    if (!user) throw notFound('找不到這個帳號');

    const roleChanges = changes.role !== undefined && changes.role !== user.role;
    const disables = changes.is_active === false && Boolean(user.is_active);

    if (userId === actor.id && (roleChanges || disables)) {
      throw badRequest('LAST_ADMIN_REQUIRED', LAST_ADMIN_MESSAGE);
    }
    if (user.role === 'admin' && user.is_active && (roleChanges || disables)) {
      const [admins] = await conn.execute(
        "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND is_active = 1 AND id <> ? FOR UPDATE",
        [userId],
      );
      if (Number(admins[0].n) === 0) throw badRequest('LAST_ADMIN_REQUIRED', LAST_ADMIN_MESSAGE);
    }
    if (user.role === 'assignee' && roleChanges) {
      const [open] = await conn.execute(
        "SELECT COUNT(*) AS n FROM tickets WHERE assignee_id = ? AND status IN ('assigned', 'in_progress') AND deleted_at IS NULL",
        [userId],
      );
      if (Number(open[0].n) > 0) {
        throw badRequest('ASSIGNEE_HAS_OPEN_TICKETS', '這位處理者還有未結的工單，請先改派後再變更角色', {
          role: '這位處理者還有未結的工單，請先改派後再變更角色',
        });
      }
    }

    const sets = [];
    const params = [];
    if (changes.display_name !== undefined) {
      sets.push('display_name = ?');
      params.push(changes.display_name);
    }
    if (changes.role !== undefined) {
      sets.push('role = ?');
      params.push(changes.role);
    }
    if (changes.is_active !== undefined) {
      sets.push('is_active = ?');
      params.push(changes.is_active ? 1 : 0);
    }
    if (passwordHash) {
      sets.push('password_hash = ?');
      params.push(passwordHash);
    }
    if (sets.length) await conn.execute(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...params, userId]);
  });

  return getUser(userId);
}
