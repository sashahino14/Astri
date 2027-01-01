// backend/routes/tools.js
import { Router } from 'express';
import { getZoneInfo } from '../services/time.js';
import { evalSimpleExpression } from '../services/calculator.js';

const router = Router();
router.get('/time', (req, res) => {
  res.json(getZoneInfo(String(req.query.tz || 'Africa/Abidjan')));
});
router.post('/calc', (req, res) => {
  try {
    res.json({ result: evalSimpleExpression(req.body?.expr || '') });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
export default router;
