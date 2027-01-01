export async function convertCurrency({ amount = 1, from = 'EUR', to = 'XOF' }) {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount)) {
    throw new Error('Montant invalide');
  }

  const params = new URLSearchParams({
    amount: String(numericAmount),
    from: String(from).toUpperCase(),
    to: String(to).toUpperCase(),
  });

  const res = await fetch(`/api/currency/convert?${params.toString()}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erreur conversion (${res.status})`);
  }
  return data;
}

export function formatAmount(value, currency = 'XOF') {
  try {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency,
      maximumFractionDigits: currency === 'XOF' ? 0 : 2,
    }).format(value);
  } catch {
    return `${value} ${currency}`;
  }
}
