import request from 'supertest';
import { app } from '../src/app.js';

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
