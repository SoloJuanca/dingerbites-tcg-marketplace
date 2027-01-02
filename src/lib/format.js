export const formatMoney = (value) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(value || 0);

export const formatDateTime = (value) =>
  new Date(value).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

/** [1, 16] -> "1 y 16" */
export const formatDays = (days) => new Intl.ListFormat('es-MX').format(days.map(String));
