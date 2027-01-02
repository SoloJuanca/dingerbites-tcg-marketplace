'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { useAuth } from '../../../lib/AuthContext';
import styles from './PackageActions.module.css';

const REASONS = [
  ['not_shipped', 'No lo han enviado'],
  ['not_received', 'No me llegó'],
  ['damaged', 'Llegó dañado o no es lo que compré'],
  ['other', 'Otro problema']
];

/** What a buyer can do with one package: confirm it arrived, or report a problem. */
export default function PackageActions({ orderId, accessKey, pack, onChange }) {
  const { apiRequest } = useAuth();
  const [mode, setMode] = useState(null);
  const [claim, setClaim] = useState({ reason: 'not_received', description: '' });
  const [busy, setBusy] = useState(false);

  async function send(url, body, message) {
    setBusy(true);
    try {
      const response = await apiRequest(url, { method: 'POST', body: JSON.stringify({ slice_id: pack.id, key: accessKey, ...body }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      toast.success(message);
      setMode(null);
      onChange();
    } catch (error) {
      toast.error(error.message || 'Algo salió mal. Intenta de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  if (!pack.can_confirm && !pack.can_claim) return null;

  if (mode === 'confirm') {
    return (
      <div className={styles.box}>
        <p>¿Ya tienes las cartas y están bien? Con esto liberamos el pago del vendedor.</p>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} disabled={busy} onClick={() => send(`/api/orders/${orderId}/received`, {}, 'Entrega confirmada')}>Sí, todo bien</button>
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => setMode(null)}>Todavía no</button>
        </div>
      </div>
    );
  }

  if (mode === 'claim') {
    return (
      <form
        className={styles.box}
        onSubmit={(event) => {
          event.preventDefault();
          send('/api/disputes', { order_id: orderId, ...claim }, 'Recibimos tu reclamo');
        }}
      >
        <label htmlFor={`reason-${pack.id}`}>¿Qué pasó?</label>
        <select id={`reason-${pack.id}`} value={claim.reason} onChange={(event) => setClaim({ ...claim, reason: event.target.value })}>
          {REASONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <label htmlFor={`description-${pack.id}`}>Cuéntanos los detalles</label>
        <textarea id={`description-${pack.id}`} required rows={4} maxLength={1000} value={claim.description} onChange={(event) => setClaim({ ...claim, description: event.target.value })} />
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} disabled={busy}>Enviar reclamo</button>
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => setMode(null)}>Cancelar</button>
        </div>
      </form>
    );
  }

  return (
    <div className={styles.actions}>
      {pack.can_confirm && <button type="button" className={styles.primary} onClick={() => setMode('confirm')}>Ya lo recibí</button>}
      {pack.can_claim && <button type="button" className={styles.secondary} onClick={() => setMode('claim')}>Reportar un problema</button>}
    </div>
  );
}
