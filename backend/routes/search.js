// backend/routes/search.js
import { Router } from 'express';
const router = Router();
router.get('/', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.status(400).json({ error: 'Paramètre q requis' });
  res.json({ query: q, results: [] });
});
export default router;
