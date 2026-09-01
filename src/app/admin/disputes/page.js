'use client';

import AdminLayout from '../../../components/admin/AdminLayout/AdminLayout';
import styles from '../admin.module.css';

export default function AdminDisputesPage() {
  return (
    <AdminLayout>
      <section className={styles.page}>
        <h1>Disputas</h1>
        <p>Gestiona cancelaciones por no envío en 48h y reclamos por producto dañado.</p>
      </section>
    </AdminLayout>
  );
}
