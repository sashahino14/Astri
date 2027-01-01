// backend/services/time.js
export function getZoneInfo(timeZone = 'Africa/Abidjan') {
  const now = new Date();
  const formatted = new Intl.DateTimeFormat('fr-FR', {
    timeZone,
    dateStyle: 'full',
    timeStyle: 'medium',
  }).format(now);
  return { timeZone, formatted, iso: now.toISOString() };
}
