import { existsSync } from 'node:fs';
import path from 'node:path';

// Load server/.env with Node's built-in loader (no dotenv dependency).
// Variables already set in the real environment win.
const envFile = path.resolve(import.meta.dirname, '..', '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const isTest = process.env.NODE_ENV === 'test';

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name} (see server/.env.example)`);
  return value;
}

const jwtSecret = required('JWT_SECRET');
if (!isTest && (jwtSecret === 'change-me' || jwtSecret.length < 32)) {
  throw new Error('JWT_SECRET must be a random string of at least 32 characters');
}

const dbHost = required('DB_HOST');
const isLoopback = ['127.0.0.1', 'localhost', '::1'].includes(dbHost);

// MySQL 8 caching_sha2_password needs the server's RSA key on non-TLS connections.
// Fetching it is only safe when traffic never leaves this machine (loopback).
// Any remote database must use TLS: set DB_SSL=true.
function dbTransport() {
  if (process.env.DB_SSL === 'true') return { ssl: { rejectUnauthorized: true } };
  if (isLoopback) return { allowPublicKeyRetrieval: true };
  throw new Error('DB_HOST is not a loopback address: set DB_SSL=true to connect over TLS');
}

export const config = {
  isTest,
  port: Number(process.env.PORT ?? 3000),
  clientOrigin: required('CLIENT_ORIGIN'),
  jwtSecret,
  jwtExpiresIn: '8h',
  bcryptCost: 12,
  db: {
    host: dbHost,
    port: Number(process.env.DB_PORT ?? 3306),
    user: required('DB_USER'),
    password: process.env.DB_PASSWORD ?? '',
    database: isTest ? required('DB_NAME_TEST') : required('DB_NAME'),
    ...dbTransport(),
  },
  // Tests write to their own folder so they never touch real uploads.
  uploadDir: path.resolve(import.meta.dirname, '..', isTest ? 'tests/tmp-uploads' : 'uploads'),
};
