// `npm run db:reset` — drop all tables, run schema.sql, insert seed data (SPEC 2, 8).
// Development / demo only: the seed passwords are public, change them before any real use.
import { config } from '../src/config.js';
import { resetDatabase } from './resetDatabase.js';

try {
  await resetDatabase();
  console.log(`Database "${config.db.database}" reset and seeded.`);
} catch (err) {
  console.error(`Reset failed for database "${config.db.database}":`, err.message);
  process.exitCode = 1;
}
