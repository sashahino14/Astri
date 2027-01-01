/**
 * Client SSE pour POST /api/chat/stream
 */
export async function streamChat({
  messages,
  model = 'fast',
  skill = null,
  signal,
  onThinking,
  onDelta,
}) {
  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({ messages, model, skill }),
  });

  if (!res.ok) {
    throw new Error(`Erreur serveur ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let answer = '';
  let thinking = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const raw = line.slice(5).trim();
      if (!raw || raw === '[DONE]') continue;

      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        continue;
      }

      if (data.error) {
        throw new Error(data.error);
      }

      const d = data.choices?.[0]?.delta ?? data;
      const rChunk = d.reasoning_content || d.reasoning || '';
      const aChunk = d.delta || d.content || '';

      if (rChunk) {
        thinking += rChunk;
        onThinking?.(thinking);
      }
      if (aChunk) {
        answer += aChunk;
        onDelta?.(answer);
      }
    }
  }

  if (!answer) {
    throw new Error('Réponse vide du serveur');
  }

  return { answer, thinking };
}
