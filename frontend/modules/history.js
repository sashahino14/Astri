const PREFIX = 'astria.';

export const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      if (raw === null) return fallback;
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      /* stockage indisponible */
    }
  },
};

export function loadHistory() {
  const data = store.get('history', []);
  return Array.isArray(data) ? data : [];
}

export function saveHistory(history) {
  store.set('history', history);
}

export function getLastUserMessage(history) {
  for (let i = history.length - 1; i >= 0; i -= 1) {
    if (history[i]?.role === 'user') return history[i];
  }
  return null;
}
