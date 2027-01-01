import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SKILLS_DIR = path.resolve(__dirname, '..', 'skills');

const SKILL_FILES = {
  'paper-math': 'paper-math.md',
  'world-timezones': 'world-timezones.md',
  'chart-plotter': 'chart-plotter.md',
};

export async function buildSystemPrompt(skill) {
  const parts = [];
  const basePath = path.join(SKILLS_DIR, 'base.md');
  try {
    const base = (await fs.readFile(basePath, 'utf8')).trim();
    if (base) parts.push(base);
  } catch {
    parts.push('Tu es Astria, une assistante technique directe, précise et pragmatique.');
  }

  const file = SKILL_FILES[skill || ''];
  if (file) {
    try {
      const skillText = (await fs.readFile(path.join(SKILLS_DIR, file), 'utf8')).trim();
      if (skillText) parts.push(skillText);
    } catch {
      // Skill optionnel absent
    }
  }
  return parts.join('\n\n');
}

export function resolveModel(mode) {
  return mode === 'reasoning'
    ? process.env.DEEPSEEK_REASONING_MODEL || 'deepseek-reasoner'
    : process.env.DEEPSEEK_FAST_MODEL || 'deepseek-chat';
}

export async function streamDeepSeek({ messages, model, skill, signal, onEvent }) {
  const apiKey = (process.env.DEEPSEEK_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('DEEPSEEK_API_KEY manquante dans .env');
  }

  const baseUrl = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');
  const systemPrompt = await buildSystemPrompt(skill);

  const payloadMessages = [];
  if (systemPrompt) payloadMessages.push({ role: 'system', content: systemPrompt });
  for (const m of messages.slice(-30)) {
    payloadMessages.push({ role: m.role, content: m.content });
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    signal,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: resolveModel(model),
      messages: payloadMessages,
      stream: true,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`DeepSeek ${res.status}: ${errText.slice(0, 300)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const raw = line.slice(5).trim();
      if (!raw) continue;
      if (raw === '[DONE]') {
        onEvent({ done: true });
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        continue;
      }
      const delta = parsed?.choices?.[0]?.delta || {};
      const out = {
        delta: delta.content || '',
        reasoning_content: delta.reasoning_content || '',
      };
      if (out.delta || out.reasoning_content) onEvent(out);
    }
  }
  onEvent({ done: true });
}
