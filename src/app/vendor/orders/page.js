'use client';

import { useEffect, useState } from 'react';
import VendorLayout from '../../../components/vendor/VendorLayout/VendorLayout';
import { getAuthToken } from '../../../lib/auth-client';
import styles from '../vendor.module.css';

export default function VendorOrdersPage() {
  const [orders, setOrders] = useState([]);

  useEffect(() => {
    fetch('/api/vendor/orders', { headers: { Authorization: `Bearer ${getAuthToken()}` } })
      .then((r) => r.json())
      .then((data) => setOrders(data.orders || []));
  }, []);

  return (
    <VendorLayout>
      <section className={styles.page}>
        <h1>Pedidos</h1>
        <div className={styles.list}>
          {orders.map((order) => (
            <article key={order.id} className={styles.listItem}>
              <div>
                <strong>{order.order_number}</strong>
                <p>{order.customer_name || order.customer_email}</p>
              </div>
              <strong>${Number(order.total).toFixed(2)} MXN</strong>
            </article>
          ))}
          {orders.length === 0 && <p>No hay pedidos aún.</p>}
        </div>
      </section>
    </VendorLayout>
  );
}
