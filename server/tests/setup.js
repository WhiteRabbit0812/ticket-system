import { afterAll, beforeAll } from 'vitest';
import { resetDatabase } from '../db/resetDatabase.js';
import { config } from '../src/config.js';
import { pool } from '../src/db.js';

if (!config.isTest || config.db.database !== process.env.DB_NAME_TEST) {
  throw new Error('Refusing to run tests against a non-test database');
}

// Rebuild schema + seed data before each test file (SPEC 2 `npm test`).
beforeAll(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await pool.end();
});
