import mysql from 'mysql2/promise';
import { config } from './config.js';

// Shared pool. multipleStatements stays OFF here: every query in the app must be a
// single parameterized statement (SPEC 2, 9).
export const pool = mysql.createPool({
  ...config.db,
  charset: 'utf8mb4',
  connectionLimit: 10,
  // Return DATETIME as 'YYYY-MM-DD HH:MM:SS' strings so the API shows exactly what MySQL stores.
  dateStrings: true,
  supportBigNumbers: true,
});

/** Run a parameterized query and return the rows (or the result header for writes). */
export async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

/**
 * Run fn(conn) inside a transaction. Commits when fn resolves, rolls back when it throws.
 * Used for reassignment (SPEC 5.2: ticket update + reassign_logs insert together).
 */
export async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * The one place that produces the "not soft-deleted" condition (SPEC 5.4, T4.3).
 * Every ticket query must use this instead of writing the condition by hand.
 *   notDeleted()      -> "deleted_at IS NULL"
 *   notDeleted('t')   -> "t.deleted_at IS NULL"
 */
export function notDeleted(alias) {
  return alias ? `${alias}.deleted_at IS NULL` : 'deleted_at IS NULL';
}

/**
 * The opposite of notDeleted(): only soft-deleted rows. Used solely by the admin
 * 「已刪除工單」 list and restore (SPEC 5.4 實作補充).
 */
export function isDeleted(alias) {
  return alias ? `${alias}.deleted_at IS NOT NULL` : 'deleted_at IS NOT NULL';
}
