'use client';

import AdminLayout from '../../../components/admin/AdminLayout/AdminLayout';
import { useEffect, useState } from 'react';
import { getAuthToken } from '../../../lib/auth-client';
import styles from '../admin.module.css';

export default function AdminSyncPage() {
  const [events, setEvents] = useState([]);

  useEffect(() => {
    fetch('/api/admin/dashboard?type=sync', {
      headers: { Authorization: `Bearer ${getAuthToken()}` }
    })
      .then((r) => r.json())
      .then((d) => setEvents(d.events || []));
  }, []);

  return (
    <AdminLayout>
      <section className={styles.page}>
        <h1>Sync con e-commerce</h1>
        <ul>
          {events.map((e) => (
            <li key={e.id}>{e.action} · {e.direction} · {e.status} · {e.tcg_product_id}</li>
          ))}
        </ul>
      </section>
    </AdminLayout>
  );
}
