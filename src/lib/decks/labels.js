/** "2026-11-22" as "22 nov 2026". */
export function formatDeckDate(date) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export const formatPlacing = (placing) => `${placing}.º lugar`;
