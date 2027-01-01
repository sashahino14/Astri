// backend/routes/currency.js
import { Router } from 'express';
const router = Router();
// Taux fixes de référence XOF (1 EUR = 655.957 XOF) à remplacer par un flux live
const EUR_TO_XOF = 655.957;
router.get('/convert', (req, res) => {
  const amount = Number(req.query.amount ?? 1);
  const from = String(req.query.from || 'EUR').toUpperCase();
  const to = String(req.query.to || 'XOF').toUpperCase();
  if (!Number.isFinite(amount)) return res.status(400).json({ error: 'Montant invalide' });
  let rate = 1;
  if (from === 'EUR' && to === 'XOF') rate = EUR_TO_XOF;
  else if (from === 'XOF' && to === 'EUR') rate = 1 / EUR_TO_XOF;
  else return res.status(400).json({ error: 'Paire non configurée dans le stub' });
  res.json({ from, to, amount, converted: Number((amount * rate).toFixed(2)) });
});
export default router;
