import { Router } from 'express';
import { getDashboard } from '../../services/dashboardService.js';

// GET /api/admin/dashboard (US7). Mounted under /api/admin → authenticate + requireRole('admin').
const router = Router();

router.get('/', async (req, res) => {
  res.json(await getDashboard());
});

export default router;
