import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { listActiveAssignees, listActiveCategories } from '../services/lookups.js';

// Shared dropdown data for every logged-in user (SPEC 6.1).
// Mounted at the /api root, so auth is per route (a router-level use() would turn
// unknown /api paths into 401 instead of 404).
const router = Router();

// GET /api/categories — enabled categories [{ id, name }] (T6.3: never hard-coded in the UI).
router.get('/categories', authenticate, async (req, res) => {
  res.json(await listActiveCategories());
});

// GET /api/assignees — enabled assignees [{ id, display_name, open_ticket_count }].
router.get('/assignees', authenticate, async (req, res) => {
  res.json(await listActiveAssignees());
});

export default router;
