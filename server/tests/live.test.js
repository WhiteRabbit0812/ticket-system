// SPEC 15: in live mode Express also serves the built React app, with security headers.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { bearer, loginAs } from './helpers.js';

const dist = path.resolve(import.meta.dirname, 'tmp-uploads', 'fake-dist');
let live;

beforeAll(async () => {
  await mkdir(path.join(dist, 'assets'), { recursive: true });
  await writeFile(path.join(dist, 'index.html'), '<!doctype html><div id="root"></div>');
  await writeFile(path.join(dist, 'assets', 'app-abc123.js'), 'console.log(1)');
  live = createApp({ serveClient: true, clientDist: dist });
});

afterAll(() => rm(dist, { recursive: true, force: true }));

describe('SPEC 15 上線模式', () => {
  it('LIVE-1 前端路由（/login、/tickets/5、/admin/users）都回傳 index.html', async () => {
    for (const url of ['/', '/login', '/tickets/5', '/admin/users']) {
      const res = await request(live).get(url);
      expect(res.status, url).toBe(200);
      expect(res.headers['content-type'], url).toMatch(/text\/html/);
      expect(res.text, url).toContain('<div id="root">');
      expect(res.headers['cache-control'], url).toBe('no-cache');
    }
  });

  it('LIVE-2 靜態檔案可以下載，並可長期快取', async () => {
    const res = await request(live).get('/assets/app-abc123.js');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
    expect(res.headers['cache-control']).toMatch(/immutable/);
  });

  it('LIVE-3 API 照常運作；不存在的 API 仍回 404 JSON，不會變成網頁', async () => {
    const token = await loginAs('mei');
    const ok = await request(live).get('/api/categories').set(bearer(token));
    expect(ok.status).toBe(200);
    const missing = await request(live).get('/api/no-such-thing');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
    expect((await request(live).get('/api/tickets/reported')).status).toBe(401);
  });

  it('LIVE-4 所有回應都有安全標頭（CSP、禁止嵌入 iframe、nosniff）', async () => {
    for (const url of ['/login', '/api/categories']) {
      const res = await request(live).get(url);
      expect(res.headers['content-security-policy'], url).toContain("default-src 'self'");
      expect(res.headers['content-security-policy'], url).toContain("frame-ancestors 'none'");
      expect(res.headers['x-frame-options'], url).toBe('DENY');
      expect(res.headers['x-content-type-options'], url).toBe('nosniff');
      expect(res.headers['x-powered-by'], url).toBeUndefined();
    }
  });

  it('LIVE-5 非 GET 的未知路徑回 404 JSON', async () => {
    const res = await request(live).post('/tickets/5').send({});
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
