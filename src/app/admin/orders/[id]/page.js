'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useAuth } from '../../../../lib/AuthContext';
import { getStatusColor, getStatusLabel } from '../../../../lib/orderStatus';
import AdminLayout from '../../../../components/admin/AdminLayout/AdminLayout';
import RefundPackage from './RefundPackage';
import styles from './order-detail.module.css';

function formatCurrency(amount) {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(amount || 0);
}

function formatDate(value) {
  if (!value) return 'Pendiente';
  return new Date(value).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
}

function Field({ label, children }) {
  return (
    <div className={styles.deliveryItem}>
      <label>{label}:</label>
      <span>{children}</span>
    </div>
  );
}

// Read only: statuses change with the payment and the shipment of each seller.
export default function AdminOrderDetail() {
  const { id } = useParams();
  const router = useRouter();
  const { apiRequest, isAuthenticated } = useAuth();
  const [details, setDetails] = useState(null);
  const [error, setError] = useState('');

  async function loadOrder() {
    try {
      const response = await apiRequest(`/api/orders/${id}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setDetails(data);
    } catch (loadError) {
      setError(loadError.message || 'No se pudo cargar el pedido');
    }
  }

  useEffect(() => {
    if (isAuthenticated) loadOrder();
  }, [id, isAuthenticated]);

  if (!details) {
    return (
      <AdminLayout title="Detalle del pedido">
        <div className={error ? styles.error : styles.loading}>
          <p>{error || 'Cargando pedido...'}</p>
        </div>
      </AdminLayout>
    );
  }

  const { order, packages, items } = details;

  return (
    <AdminLayout title={`Pedido ${order.order_number}`}>
      <div className={styles.container}>
        <div className={styles.header}>
          <button type="button" className={styles.backButton} onClick={() => router.push('/admin/orders')}>
            Volver a pedidos
          </button>
          <span className={styles.statusBadge} style={{ backgroundColor: getStatusColor(order.status_name) }}>
            {getStatusLabel(order.status_name)}
          </span>
        </div>

        <div className={styles.content}>
          <div className={styles.section}>
            <h2>Cliente y entrega</h2>
            <div className={styles.deliveryInfo}>
              <Field label="Nombre">{order.customer_name || 'Cliente invitado'}</Field>
              <Field label="Correo">{order.customer_email || 'Sin correo'}</Field>
              <Field label="Teléfono">{order.customer_phone || 'Sin teléfono'}</Field>
              <Field label="Dirección">{order.shipping_address_formatted || 'Sin dirección'}</Field>
              <Field label="Fecha">{formatDate(order.created_at)}</Field>
            </div>
          </div>

          {packages.map((pack) => (
            <div key={pack.id} className={styles.section}>
              <h2>{pack.vendor_name}</h2>
              <div className={styles.deliveryInfo}>
                <Field label="Pago">{pack.payment_label}</Field>
                <Field label="Enviar antes de">{formatDate(pack.ship_by_at)}</Field>
                <Field label="Enviado">{formatDate(pack.shipped_at)}</Field>
                <Field label="Entregado">{formatDate(pack.delivered_at)}</Field>
                {pack.tracking_number && (
                  <Field label="Guía">{[pack.carrier, pack.tracking_number].filter(Boolean).join(' ')}</Field>
                )}
              </div>
              <div className={styles.orderItems}>
                {items.filter((item) => item.package_id === pack.id).map((item) => (
                  <div key={item.id} className={styles.orderItem}>
                    <div className={styles.itemInfo}>
                      <h4>{item.product_name}</h4>
                      <p>{item.variant_name}</p>
                      <p>{item.quantity} × {formatCurrency(item.unit_price)}</p>
                    </div>
                    <div className={styles.itemTotal}>{formatCurrency(item.total_price)}</div>
                  </div>
                ))}
              </div>
              {pack.can_refund && <RefundPackage pack={pack} onDone={loadOrder} />}
            </div>
          ))}

          <div className={styles.section}>
            <h2>Resumen</h2>
            <div className={styles.financialSummary}>
              <div className={styles.financialRow}>
                <span>Subtotal</span>
                <span>{formatCurrency(order.subtotal)}</span>
              </div>
              <div className={styles.financialRow}>
                <span>Envío</span>
                <span>{formatCurrency(order.shipping_amount)}</span>
              </div>
              <div className={styles.financialRowTotal}>
                <strong>Total</strong>
                <strong>{formatCurrency(order.total_amount)}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
