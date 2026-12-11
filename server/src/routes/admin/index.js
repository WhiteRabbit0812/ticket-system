import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/requireRole.js';

// Every /api/admin/* route goes through authenticate + requireRole('admin') here,
// once, before any sub-router (T1.3, SPEC 6.3). Sub-routers must be mounted below.
const router = Router();
router.use(authenticate, requireRole('admin'));

// Stage 2 mounts: tickets, users, categories.

export default router;
