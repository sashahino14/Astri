const SKILL_PROMPTS = {
  'paper-math':
    'Mode Paper Math actif : rédige les dérivations étape par étape avec notations claires.',
  'world-timezones':
    'Mode World Timezones actif : vérifie explicitement les décalages UTC et fuseaux horaires.',
  'chart-plotter':
    'Mode Chart Plotter actif : structure les séries numériques en tableaux ou données prêtes à tracer.',
};

const BASE_PROMPT = [
  'Tu es Astria, une assistante technique directe, précise et pragmatique.',
  "- Réponds en français sauf si l'utilisateur demande une autre langue.",
  '- Quand du code est demandé, fournis des fichiers complets et prêts à l’emploi.',
  '- Sois concis sur les explications inutiles.',
].join('\n');

function buildSystemPrompt(skill) {
  const extra = SKILL_PROMPTS[skill] || '';
  return extra ? `${BASE_PROMPT}\n\n${extra}` : BASE_PROMPT;
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function handleHealth(env) {
  return jsonResponse({
    ok: true,
    runtime: 'cloudflare-worker',
    configured: Boolean((env.DEEPSEEK_API_KEY || '').trim()),
    models: {
      fast: env.DEEPSEEK_FAST_MODEL || 'deepseek-chat',
      reasoning: env.DEEPSEEK_REASONING_MODEL || 'deepseek-reasoner',
    },
  });
}

async function handleChatStream(request, env) {
  const apiKey = (env.DEEPSEEK_API_KEY || '').trim();
  if (!apiKey) {
    return jsonResponse({ error: 'DEEPSEEK_API_KEY manquante dans les secrets Worker' }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'JSON invalide' }, 400);
  }

  const messages = Array.isArray(body?.messages) ? body.messages : [];
  if (!messages.length) {
    return jsonResponse({ error: 'messages requis' }, 400);
  }

  const mode = body?.model === 'reasoning' ? 'reasoning' : 'fast';
  const modelName =
    mode === 'reasoning'
      ? env.DEEPSEEK_REASONING_MODEL || 'deepseek-reasoner'
      : env.DEEPSEEK_FAST_MODEL || 'deepseek-chat';

  const baseUrl = (env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');
  const upstreamMessages = [
    { role: 'system', content: buildSystemPrompt(body?.skill) },
    ...messages.slice(-30).map((m) => ({
      role: m.role,
      content: String(m.content ?? ''),
    })),
  ];

  const upstream = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    signal: request.signal,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: modelName,
      messages: upstreamMessages,
      stream: true,
    }),
  });

  if (!upstream.ok) {
    const errText = await upstream.text();
    return jsonResponse(
      { error: `DeepSeek ${upstream.status}: ${errText.slice(0, 300)}` },
      upstream.status
    );
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const stream = new ReadableStream({
    async start(controller) {
      const reader = upstream.body.getReader();
      let buffer = '';

      const sendEvent = (payload) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      try {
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
              controller.enqueue(encoder.encode('data: [DONE]\n\n'));
              controller.close();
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
            if (out.delta || out.reasoning_content) sendEvent(out);
          }
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      } catch (err) {
        if (request.signal.aborted) {
          controller.close();
          return;
        }
        sendEvent({ error: err?.message || 'Erreur de streaming' });
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/health' && request.method === 'GET') {
      return handleHealth(env);
    }

    if (url.pathname === '/api/chat/stream' && request.method === 'POST') {
      return handleChatStream(request, env);
    }

    if (url.pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'Route non activée sur Worker' }, 501);
    }

    return env.ASSETS.fetch(request);
  },
};
