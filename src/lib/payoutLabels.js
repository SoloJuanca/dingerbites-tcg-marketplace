export const PAYOUT_LABELS = {
  pending: 'Por enviar',
  sending: 'Enviando, sin confirmar',
  sent: 'Enviado, en proceso',
  paid: 'Pagado',
  failed: 'No se envió. El dinero volvió al saldo'
};

export const REFUND_LABELS = {
  pending: 'Por enviar',
  unconfirmed: 'Sin confirmar. Revísalo en Openpay antes de reintentar',
  manual: 'Transfiere tú: pagó por SPEI, o hay un contracargo',
  failed: 'Openpay lo rechazó'
};

export const LEDGER_LABELS = {
  sale: 'Venta',
  shipping: 'Envío pagado por ti',
  commission: 'Comisión de Dingerbites',
  isr: 'Retención de ISR',
  iva: 'Retención de IVA',
  refund: 'Venta cancelada',
  payout: 'Pago a tu cuenta',
  payout_return: 'Pago devuelto a tu saldo'
};

export const DISPUTE_REASONS = {
  not_shipped: 'No lo enviaron',
  not_received: 'No llegó',
  damaged: 'Llegó dañado o distinto',
  other: 'Otro'
};
