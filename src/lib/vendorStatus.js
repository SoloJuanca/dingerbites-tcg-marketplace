export const VENDOR_STATUSES = {
  in_review: { label: 'Por revisar', color: '#b45309' },
  active: { label: 'Aprobado', color: '#15803d' },
  pending_kyc: { label: 'Incompleto', color: '#4b5563' },
  rejected: { label: 'Con cambios pedidos', color: '#b91c1c' },
  suspended: { label: 'Suspendido', color: '#7f1d1d' }
};

export const REVIEW_ACTION_LABELS = {
  submit: 'Envió su solicitud',
  approve: 'Aprobado',
  reject: 'Cambios pedidos',
  suspend: 'Suspendido',
  reinstate: 'Reactivado',
  limits: 'Topes actualizados'
};
