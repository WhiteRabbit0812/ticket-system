// Fresh seed data in the TEST database before every E2E run.
import { execFileSync } from 'node:child_process';
import path from 'node:path';

export default function globalSetup() {
  execFileSync(process.execPath, ['db/seed.js'], {
    cwd: path.resolve(import.meta.dirname, '../server'),
    env: { ...process.env, NODE_ENV: 'test' },
    stdio: 'inherit',
  });
}
