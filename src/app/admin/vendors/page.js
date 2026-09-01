'use client';

import AdminLayout from '../../../components/admin/AdminLayout/AdminLayout';
import { useEffect, useState } from 'react';
import { getAuthToken } from '../../../lib/auth-client';
import styles from '../admin.module.css';

export default function AdminVendorsPage() {
  const [vendors, setVendors] = useState([]);

  useEffect(() => {
    fetch('/api/admin/dashboard?type=vendors', {
      headers: { Authorization: `Bearer ${getAuthToken()}` }
    })
      .then((r) => r.json())
      .then((d) => setVendors(d.vendors || []));
  }, []);

  return (
    <AdminLayout>
      <section className={styles.page}>
        <h1>Vendedores</h1>
        <ul>
          {vendors.map((v) => (
            <li key={v.id}>{v.display_name} — {v.status} — {v.charges_enabled ? 'Cobros OK' : 'Pendiente'}</li>
          ))}
        </ul>
      </section>
    </AdminLayout>
  );
}
