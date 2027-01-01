export async function searchWeb(query, { limit = 5, signal } = {}) {
  const cleaned = String(query ?? '').trim();
  if (!cleaned) {
    throw new Error('Requête de recherche vide');
  }

  const params = new URLSearchParams({
    q: cleaned,
    limit: String(limit),
  });

  const res = await fetch(`/api/search?${params.toString()}`, { signal });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erreur recherche (${res.status})`);
  }

  return Array.isArray(data.results) ? data.results : [];
}

export function formatSearchContext(query, results) {
  if (!results.length) return '';
  const lines = results.map((item, idx) => {
    const title = item.title || item.name || `Source ${idx + 1}`;
    const url = item.url || '';
    const snippet = item.snippet || item.description || '';
    return `${idx + 1}. ${title}${url ? ` (${url})` : ''} — ${snippet}`;
  });
  return `Résultats web pour "${query}" :\n${lines.join('\n')}`;
}
