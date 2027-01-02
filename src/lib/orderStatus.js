// Labels and colors of the statuses in the `orders` and `order_slices` tables.

export const ORDER_STATUSES = [
  { id: 'pending', label: 'Pago pendiente', color: '#b45309' },
  { id: 'paid', label: 'Por enviar', color: '#8b5cf6' },
  { id: 'shipped', label: 'Enviado', color: '#3b82f6' },
  { id: 'completed', label: 'Completado', color: '#059669' },
  { id: 'cancelled', label: 'Cancelado', color: '#ef4444' },
  { id: 'refunded', label: 'Reembolsado', color: '#6b7280' }
];

const SLICE_LABELS = {
  pending: 'Pago pendiente',
  captured: 'Pagado',
  cancelled: 'Cancelado',
  refunded: 'Reembolsado',
  disputed: 'En disputa'
};

const byId = new Map(ORDER_STATUSES.map((status) => [status.id, status]));

export function getStatusLabel(id) {
  return byId.get(id)?.label || id;
}

export function getStatusColor(id) {
  return byId.get(id)?.color || '#6b7280';
}

export function getPaymentLabel(sliceStatus) {
  return SLICE_LABELS[sliceStatus] || sliceStatus;
}
