import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import chatRouter from './routes/chat.js';
import searchRouter from './routes/search.js';
import currencyRouter from './routes/currency.js';
import toolsRouter from './routes/tools.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');

const app = express();
const PORT = Number(process.env.PORT || 8000);
const HOST = process.env.HOST || '127.0.0.1';

app.use(express.json({ limit: '1mb' }));

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    configured: Boolean((process.env.DEEPSEEK_API_KEY || '').trim()),
    models: {
      fast: process.env.DEEPSEEK_FAST_MODEL || 'deepseek-chat',
      reasoning: process.env.DEEPSEEK_REASONING_MODEL || 'deepseek-reasoner',
    },
  });
});

app.use('/api/chat', chatRouter);
app.use('/api/search', searchRouter);
app.use('/api/currency', currencyRouter);
app.use('/api/tools', toolsRouter);

app.use(express.static(FRONTEND_DIR));
app.get('*', (_req, res) => {
  res.sendFile(path.join(FRONTEND_DIR, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Astria prêt sur http://${HOST}:${PORT}`);
});
