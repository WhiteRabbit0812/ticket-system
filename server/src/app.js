import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { config } from './config.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import adminRouter from './routes/admin/index.js';
import authRouter from './routes/auth.js';
import lookupsRouter from './routes/lookups.js';
import ticketsRouter from './routes/tickets.js';

// Security headers for the live site (SPEC 15). The React build uses no inline scripts or styles.
const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
};

/** Build the Express app. Tests import this directly (no listen). */
export function createApp({ serveClient = config.serveClient, clientDist = config.clientDist } = {}) {
  const app = express();
  app.disable('x-powered-by');

  if (serveClient) {
    app.use((req, res, next) => {
      res.set(SECURITY_HEADERS);
      next();
    });
  }

  // CORS only for CLIENT_ORIGIN (SPEC 9). The live site is same-origin, so it needs no CORS at all.
  app.use(cors({ origin: config.clientOrigin }));
  app.use(express.json({ limit: '100kb' }));

  const api = express.Router();
  api.use('/auth', authRouter);
  api.use('/admin', adminRouter);
  api.use('/tickets', ticketsRouter);
  api.use(lookupsRouter); // /categories, /assignees
  api.use(notFoundHandler);

  app.use('/api', api);

  if (serveClient) {
    // Built assets have hashed names, so they can be cached for long; index.html must always be fresh.
    app.use(express.static(clientDist, { index: false, maxAge: '30d', immutable: true }));
    const indexHtml = path.join(clientDist, 'index.html');
    // Client-side routes (/login, /tickets/12, /admin/users …) all load the React app.
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      res.set('Cache-Control', 'no-cache');
      res.sendFile(indexHtml, (err) => (err ? next(err) : undefined));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

export const app = createApp();
