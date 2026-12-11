import cors from 'cors';
import express from 'express';
import { config } from './config.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import adminRouter from './routes/admin/index.js';
import authRouter from './routes/auth.js';

/** Build the Express app. Tests import this directly (no listen). */
export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  // CORS only for CLIENT_ORIGIN (SPEC 9).
  app.use(cors({ origin: config.clientOrigin }));
  app.use(express.json({ limit: '100kb' }));

  const api = express.Router();
  api.use('/auth', authRouter);
  api.use('/admin', adminRouter);
  api.use(notFoundHandler);

  app.use('/api', api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

export const app = createApp();
