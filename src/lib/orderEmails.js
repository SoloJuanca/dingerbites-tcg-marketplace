// Notices about orders and payouts. They never stop the operation that sends them.
import { renderEmail } from './accountEmails';
import { query } from './db/index';
import { createNotification, notifyAdmins } from './db/notifications';
import { sendEmail } from './emailService';

const siteUrl = () => (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3001').replace(/\/$/, '');

export const orderPath = (order) => `/orders/${order.id}?clave=${order.access_key}`;

const formatPrice = (value) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(value);

async function send(email, title, paragraphs, button) {
  if (!email || !process.env.BREVO_API_KEY) return;
  await sendEmail({
    to: [{ email }],
    subject: `${title} - Dingerbites TCG`,
    htmlContent: renderEmail({ title, paragraphs, button: button && { label: button[0], url: `${siteUrl()}${button[1]}` } })
  });
}

const safely = (name, task) => async (...args) => {
  try {
    await task(...args);
  } catch (error) {
    console.error(`Could not send the notice "${name}":`, error);
  }
};

const getOrder = async (id) => (await query('SELECT * FROM orders WHERE id = $1', [id])).rows[0];

const getSliceContext = async (sliceId) => (await query(
  `SELECT s.*, o.order_number, o.access_key, o.customer_email, o.user_id AS buyer_id,
          v.display_name AS vendor_name, v.user_id AS vendor_user_id, u.email AS vendor_email
   FROM order_slices s JOIN orders o ON o.id = s.order_id
   JOIN vendors v ON v.id = s.vendor_id JOIN users u ON u.id = v.user_id WHERE s.id = $1`,
  [sliceId]
)).rows[0];

async function tellBuyer(slice, title, paragraphs, label = 'Ver mi pedido') {
  const link = orderPath({ id: slice.order_id, access_key: slice.access_key });
  if (slice.buyer_id) {
    await createNotification({ userId: slice.buyer_id, type: 'order', title, message: paragraphs[0], link: `/orders/${slice.order_id}` });
  }
  await send(slice.customer_email, title, paragraphs, [label, link]);
}

async function tellVendor(slice, title, paragraphs) {
  await createNotification({ userId: slice.vendor_user_id, type: 'order', title, message: paragraphs[0], link: '/vendor/orders' });
  await send(slice.vendor_email, title, paragraphs, ['Ver mis pedidos', '/vendor/orders']);
}

export const notifySpei = safely('spei', async (order, payment) => {
  const { clabe, bank, reference, agreement } = payment.spei;
  await send(order.customer_email, 'Transfiere para completar tu pedido', [
    `Transfiere exactamente ${formatPrice(payment.amount)} para pagar tu pedido ${order.order_number}. Apartamos tus cartas 24 horas.`,
    `CLABE: ${clabe}`,
    bank && `Banco: ${bank}`,
    reference && `Concepto: ${reference}`,
    agreement && `Referencia: ${agreement}`
  ], ['Ver cómo pagar', `/checkout/success?pedido=${order.id}&clave=${order.access_key}`]);
});

export const notifyPaid = safely('paid', async (orderId) => {
  const order = await getOrder(orderId);
  await send(order.customer_email, 'Recibimos tu pago', [
    `Tu pedido ${order.order_number} por ${formatPrice(order.total)} está pagado. Cada vendedor envía su parte por separado.`,
    'Guarda este correo: desde el enlace puedes confirmar que recibiste tus cartas o reportar un problema.'
  ], ['Ver mi pedido', orderPath(order)]);
  const { rows } = await query('SELECT id FROM order_slices WHERE order_id = $1', [orderId]);
  for (const { id } of rows) {
    await tellVendor(await getSliceContext(id), 'Tienes una venta', [
      'Un comprador ya pagó. Envía el paquete en las próximas 48 horas.'
    ]);
  }
});

export const notifyShipped = safely('shipped', async (sliceId, { carrier, trackingNumber }) => {
  const { rows: [{ auto_confirm_days: days }] } = await query("SELECT auto_confirm_days FROM platform_settings WHERE id = 'default'");
  await tellBuyer(await getSliceContext(sliceId), 'Tu paquete va en camino', [
    `Guía ${trackingNumber} de ${carrier}.`,
    `Cuando llegue, confírmalo en tu pedido. Si no reportas un problema en ${days} días, lo damos por entregado y le pagamos al vendedor.`
  ]);
});

export const notifyRefund = safely('refund', async (refund) => {
  const slice = await getSliceContext(refund.slice_id);
  await tellBuyer(slice, 'Cancelamos un paquete de tu pedido', [
    `Te vamos a devolver ${formatPrice(refund.amount)} del pedido ${slice.order_number}, de ${slice.vendor_name}.`,
    `Motivo: ${refund.reason}`
  ]);
  await tellVendor(slice, 'Se canceló una venta', [`Pedido ${slice.order_number}. Motivo: ${refund.reason}`]);
});

export const notifyDispute = safely('dispute', async (dispute) => {
  const slice = await getSliceContext(dispute.slice_id);
  await tellVendor(slice, 'Un comprador reportó un problema', [
    `Pedido ${slice.order_number}. El pago de esta venta queda detenido mientras lo revisamos.`
  ]);
  await alertAdmins('Hay un reclamo por revisar', `Pedido ${slice.order_number}, vendido por ${slice.vendor_name}.`, '/admin/disputes');
});

const vendorUser = async (vendorId) => (await query(
  'SELECT u.id, u.email FROM vendors v JOIN users u ON u.id = v.user_id WHERE v.id = $1', [vendorId]
)).rows[0];

async function tellVendorAccount(vendorId, title, message) {
  const user = await vendorUser(vendorId);
  await createNotification({ userId: user.id, type: 'payout', title, message, link: '/vendor/payouts' });
  await send(user.email, title, [message], ['Ver mis pagos', '/vendor/payouts']);
}

export const notifyPayoutPaid = safely('payout', (payout) =>
  tellVendorAccount(payout.vendor_id, 'Te enviamos tu pago',
    `${formatPrice(payout.amount)} por SPEI a tu cuenta terminada en ${payout.clabe.slice(-4)}.`));

export const notifyPayoutFailed = safely('payout failed', async (payout) => {
  await tellVendorAccount(payout.vendor_id, 'Tu banco no recibió el pago',
    `Los ${formatPrice(payout.amount)} volvieron a tu saldo. Revisa que tu CLABE sea correcta.`);
  await alertAdmins('Falló un pago a un vendedor', payout.error, '/admin/payouts');
});

export const notifyBankChanged = safely('bank account', (vendorId, clabe) =>
  tellVendorAccount(vendorId, 'Cambió la cuenta donde recibes tus pagos',
    `Ahora termina en ${clabe.slice(-4)} y se usará dentro de 3 días. Si no fuiste tú, cambia tu contraseña y escríbenos.`));

export const alertAdmins = safely('admins', async (title, message, link) => {
  await notifyAdmins({ type: 'money', title, message, link });
  await send(process.env.ADMIN_EMAIL, title, [message], ['Abrir el panel', link]);
});

