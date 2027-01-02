'use client';

import { useState } from 'react';
import { useAuth } from '../../../../lib/AuthContext';
import { formatMoney } from '../../../../lib/format';
import styles from '../../vendors/vendors.module.css';

/** Cancels one package of a paid order and sends its money back to the buyer. */
export default function RefundPackage({ pack, onDone }) {
  const { apiRequest } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await apiRequest(`/api/admin/packages/${pack.id}`, { method: 'POST', body: JSON.stringify({ reason }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      onDone();
    } catch (submitError) {
      setError(submitError.message || 'Algo salió mal');
      setBusy(false);
    }
  }

  if (!isOpen) return <button type="button" className={styles.danger} onClick={() => setIsOpen(true)}>Cancelar y reembolsar</button>;
  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor={`refund-${pack.id}`}>Motivo (lo verán el comprador y el vendedor)</label><br />
      <input id={`refund-${pack.id}`} required maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} />
      <div className={styles.actions}>
        <button type="submit" className={styles.danger} disabled={busy}>Reembolsar {formatMoney(pack.total)}</button>
        <button type="button" className={styles.tab} onClick={() => setIsOpen(false)}>Volver</button>
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </form>
  );
}
