import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/requireRole.js';
import categoriesRouter from './categories.js';
import dashboardRouter from './dashboard.js';
import ticketsRouter from './tickets.js';
import usersRouter from './users.js';

// Every /api/admin/* route goes through authenticate + requireRole('admin') here,
// once, before any sub-router (T1.3, SPEC 6.3). Sub-routers must be mounted below.
const router = Router();
router.use(authenticate, requireRole('admin'));

router.use('/dashboard', dashboardRouter);
router.use('/tickets', ticketsRouter);
router.use('/users', usersRouter);
router.use('/categories', categoriesRouter);

export default router;
