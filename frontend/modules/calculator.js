export async function calculateExpression(expr) {
  const cleaned = String(expr ?? '').trim();
  if (!cleaned) {
    throw new Error('Expression vide');
  }

  const res = await fetch('/api/tools/calc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expr: cleaned }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erreur calcul (${res.status})`);
  }
  return data.result;
}

export async function fetchTimeZone(timeZone = 'Africa/Abidjan') {
  const params = new URLSearchParams({ tz: timeZone });
  const res = await fetch(`/api/tools/time?${params.toString()}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erreur fuseau horaire (${res.status})`);
  }
  return data;
}
