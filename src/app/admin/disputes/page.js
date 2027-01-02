'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminLayout from '../../../components/admin/AdminLayout/AdminLayout';
import { useAuth } from '../../../lib/AuthContext';
import { formatDateTime, formatMoney } from '../../../lib/format';
import { DISPUTE_REASONS } from '../../../lib/payoutLabels';
import styles from '../vendors/vendors.module.css';

const STATUS = {
  open: 'Por resolver',
  resolved_refund: 'Se reembolsó al comprador',
  resolved_release: 'Se liberó el pago al vendedor',
  rejected: 'Rechazado'
};

function Dispute({ dispute, onResolve, busy }) {
  const [notes, setNotes] = useState('');
  return (
    <section className={styles.card}>
      <h2><Link href={`/admin/orders/${dispute.order_id}`}>{dispute.order_number}</Link>: {DISPUTE_REASONS[dispute.reason]}</h2>
      <p>{dispute.customer_name} ({dispute.customer_email}) compró {formatMoney(dispute.total)} a {dispute.vendor_name}. {formatDateTime(dispute.created_at)}.</p>
      <p>{dispute.shipped_at ? `Enviado el ${formatDateTime(dispute.shipped_at)}` : 'Todavía no se envía'}.</p>
      <p className={styles.about}>{dispute.description}</p>
      {dispute.status === 'open' ? (
        <>
          <label htmlFor={`notes-${dispute.id}`}>Motivo de tu decisión (si reembolsas, lo verán el comprador y el vendedor)</label>
          <textarea id={`notes-${dispute.id}`} rows={3} maxLength={300} value={notes} onChange={(event) => setNotes(event.target.value)} />
          <div className={styles.actions}>
            <button type="button" className={styles.danger} disabled={busy || !notes.trim()} onClick={() => onResolve(dispute.id, 'refund', notes)}>Reembolsar al comprador</button>
            <button type="button" className={styles.button} disabled={busy || !notes.trim()} onClick={() => onResolve(dispute.id, 'release', notes)}>
              {dispute.shipped_at ? 'Liberar pago al vendedor' : 'Cerrar reclamo'}
            </button>
          </div>
        </>
      ) : <p><strong>{STATUS[dispute.status]}.</strong> {dispute.resolution_notes}</p>}
    </section>
  );
}

export default function AdminDisputesPage() {
  const { apiRequest, isAuthenticated } = useAuth();
  const [disputes, setDisputes] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await apiRequest('/api/admin/disputes');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    setDisputes(data.disputes);
  }

  async function run(task) {
    setBusy(true);
    setError('');
    try {
      await task();
      await load();
    } catch (runError) {
      setError(runError.message || 'Algo salió mal. Actualiza la página.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (isAuthenticated) run(async () => {});
  }, [isAuthenticated]);

  const handleResolve = (id, action, notes) => run(async () => {
    const response = await apiRequest(`/api/admin/disputes/${id}`, { method: 'PATCH', body: JSON.stringify({ action, notes }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
  });

  return (
    <AdminLayout title="Reclamos">
      <div className={styles.page}>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {!disputes && !error && <p>Cargando...</p>}
        {disputes?.length === 0 && <p className={styles.card}>No hay reclamos.</p>}
        {disputes?.map((dispute) => <Dispute key={dispute.id} dispute={dispute} onResolve={handleResolve} busy={busy} />)}
      </div>
    </AdminLayout>
  );
}
