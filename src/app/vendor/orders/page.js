'use client';

import { useEffect, useState } from 'react';
import VendorLayout from '../../../components/vendor/VendorLayout/VendorLayout';
import { useAuth } from '../../../lib/AuthContext';
import { formatDateTime, formatMoney } from '../../../lib/format';
import { formatShippingAddress } from '../../../lib/orderAddress';
import vendorStyles from '../vendor.module.css';
import styles from '../money.module.css';

function getStatus(order) {
  if (order.status === 'refunded') return 'Cancelado y reembolsado';
  if (order.status === 'disputed') return 'Con un reclamo: tu pago está detenido';
  if (order.credited_at) return 'Sumado a tu saldo';
  if (order.delivered_at) return `Entregado. Se suma a tu saldo el ${formatDateTime(order.payout_eligible_at)}`;
  if (order.shipped_at) return 'Enviado. Falta que el comprador confirme';
  return `Por enviar antes del ${formatDateTime(order.ship_by_at)}`;
}

function Order({ order, canBuyLabel, onSend, busy }) {
  const [mode, setMode] = useState(null);
  const [form, setForm] = useState({ carrier: '', tracking_number: '' });
  const field = (key) => ({ id: `${key}-${order.id}`, required: true, value: form[key], onChange: (event) => setForm({ ...form, [key]: event.target.value }) });
  const address = order.shipping_address;
  const isToShip = order.status === 'captured' && !order.shipped_at;

  return (
    <article className={styles.card}>
      <div className={styles.row}>
        <h2>{order.order_number}</h2>
        <strong>{formatMoney(order.subtotal)}</strong>
      </div>
      <p>{getStatus(order)}</p>
      <ul>
        {order.items.map((item, index) => (
          <li key={index}>{item.quantity} × {item.name} ({item.condition}, {item.printing}, {item.language})</li>
        ))}
      </ul>
      {address && (
        <p>
          <strong>Enviar a:</strong> {order.customer_name}, {formatShippingAddress(address)}. Tel. {address.phone}
        </p>
      )}
      {order.tracking_number && (
        <p>Guía {order.tracking_number} de {order.carrier}. {order.label_url && <a href={order.label_url} target="_blank" rel="noopener noreferrer">Descargar guía</a>}</p>
      )}

      {isToShip && !mode && (
        <div className={vendorStyles.actions}>
          {canBuyLabel && <button type="button" className={vendorStyles.button} disabled={busy} onClick={() => onSend(order.id, { action: 'label' })}>Generar guía</button>}
          <button type="button" className={canBuyLabel ? vendorStyles.buttonSecondary : vendorStyles.button} disabled={busy} onClick={() => setMode('ship')}>Ya lo envié</button>
          <button type="button" className={vendorStyles.buttonSecondary} disabled={busy} onClick={() => setMode('cancel')}>No puedo enviarlo</button>
        </div>
      )}
      {mode === 'ship' && (
        <form className={vendorStyles.form} onSubmit={(event) => { event.preventDefault(); onSend(order.id, { action: 'ship', ...form }); }}>
          <p>Si pagaste el envío, sumamos {formatMoney(order.shipping_amount)} a tu saldo.</p>
          <div className={vendorStyles.field}><label htmlFor={`carrier-${order.id}`}>Paquetería</label><input {...field('carrier')} maxLength={60} /></div>
          <div className={vendorStyles.field}><label htmlFor={`tracking_number-${order.id}`}>Número de guía</label><input {...field('tracking_number')} minLength={5} maxLength={60} /></div>
          <div className={vendorStyles.actions}>
            <button type="submit" className={vendorStyles.button} disabled={busy}>Marcar como enviado</button>
            <button type="button" className={vendorStyles.buttonSecondary} onClick={() => setMode(null)}>Volver</button>
          </div>
        </form>
      )}
      {mode === 'cancel' && (
        <div>
          <p>Cancelaremos esta venta y le devolveremos su dinero al comprador. No se puede deshacer.</p>
          <div className={vendorStyles.actions}>
            <button type="button" className={vendorStyles.button} disabled={busy} onClick={() => onSend(order.id, { action: 'cancel' })}>Cancelar la venta</button>
            <button type="button" className={vendorStyles.buttonSecondary} onClick={() => setMode(null)}>Volver</button>
          </div>
        </div>
      )}
    </article>
  );
}

export default function VendorOrdersPage() {
  const { apiRequest, isAuthenticated } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const response = await apiRequest('/api/vendor/orders');
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setData(body);
    } catch (loadError) {
      setError(loadError.message || 'No se pudieron cargar los pedidos');
    }
  }

  useEffect(() => {
    if (isAuthenticated) load();
  }, [isAuthenticated]);

  async function handleSend(id, body) {
    setBusy(true);
    setError('');
    try {
      const response = await apiRequest(`/api/vendor/orders/${id}`, { method: 'POST', body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      await load();
    } catch (sendError) {
      setError(sendError.message || 'Algo salió mal. Intenta de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <VendorLayout>
      <section className={vendorStyles.page}>
        <h1>Pedidos</h1>
        {error && <div role="alert" className={vendorStyles.alert}>{error}</div>}
        {!data && !error && <p>Cargando...</p>}
        {data?.orders.length === 0 && <p>Todavía no tienes ventas pagadas.</p>}
        {data?.orders.map((order) => (
          <Order key={`${order.id}-${order.shipped_at}`} order={order} canBuyLabel={data.canBuyLabel} onSend={handleSend} busy={busy} />
        ))}
      </section>
    </VendorLayout>
  );
}
