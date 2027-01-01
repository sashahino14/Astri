import { Router } from 'express';
import { streamDeepSeek } from '../services/deepseek.js';

const router = Router();

router.post('/stream', async (req, res) => {
  const { messages, model = 'fast', skill = null } = req.body || {};
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'messages requis' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const controller = new AbortController();
  req.on('close', () => controller.abort());

  const write = (obj) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(obj)}\n\n`);
  };

  try {
    await streamDeepSeek({
      messages,
      model,
      skill,
      signal: controller.signal,
      onEvent: (ev) => {
        if (ev.done) {
          if (!res.writableEnded) res.write('data: [DONE]\n\n');
          return;
        }
        write(ev);
      },
    });
  } catch (err) {
    if (!controller.signal.aborted) {
      write({ error: err?.message || 'Erreur de streaming' });
      if (!res.writableEnded) res.write('data: [DONE]\n\n');
    }
  } finally {
    if (!res.writableEnded) res.end();
  }
});

export default router;
