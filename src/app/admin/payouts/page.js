'use client';

import { useEffect, useState } from 'react';
import AdminLayout from '../../../components/admin/AdminLayout/AdminLayout';
import { useAuth } from '../../../lib/AuthContext';
import { formatDateTime, formatMoney } from '../../../lib/format';
import { PAYOUT_LABELS, REFUND_LABELS } from '../../../lib/payoutLabels';
import styles from '../vendors/vendors.module.css';

const SETTINGS = [
  ['platform_fee_percent', 'Comisión (%)'],
  ['payout_days', 'Días de pago del mes, separados por comas'],
  ['payout_min_amount', 'Mínimo por pago (MXN)'],
  ['payout_hold_days', 'Días de espera después de la entrega'],
  ['auto_confirm_days', 'Días para dar por entregado sin respuesta'],
  ['min_order_amount', 'Compra mínima (MXN)'],
  ['isr_withholding_percent', 'Retención de ISR (%)'],
  ['iva_withholding_percent', 'Retención de IVA (%)']
];

const toForm = (settings) => ({ ...settings, payout_days: settings.payout_days.join(', ') });

function getBlock(seller) {
  if (seller.status !== 'active') return 'Vendedor no activo';
  if (!seller.has_bank_account) return 'Falta su CLABE';
  if (seller.is_bank_account_waiting) return 'Cambió su CLABE hace menos de 3 días';
  return 'Listo';
}

export default function AdminPayoutsPage() {
  const { apiRequest, isAuthenticated } = useAuth();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [asking, setAsking] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  async function call(url, options, message) {
    setBusy(true);
    setNotice(null);
    setAsking(null);
    try {
      const response = await apiRequest(url, options);
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      if (message) setNotice({ text: message });
      return body;
    } catch (error) {
      setNotice({ isError: true, text: error.message || 'Algo salió mal. Actualiza la página.' });
      return null;
    } finally {
      setBusy(false);
    }
  }

  const show = (body) => {
    if (!body) return;
    setData(body);
    setForm(toForm(body.settings));
  };

  useEffect(() => {
    if (isAuthenticated) call('/api/admin/payouts').then(show);
  }, [isAuthenticated]);

  async function resolve(kind, id, action) {
    const done = await call(`/api/admin/${kind}/${id}`, { method: 'PATCH', body: JSON.stringify({ action }) });
    // Also after an error: it usually means the state had already changed.
    const response = await apiRequest('/api/admin/payouts');
    if (response.ok) show(await response.json());
    if (done) setNotice({ text: 'Guardado.' });
  }

  async function handleSettings(event) {
    event.preventDefault();
    const changes = Object.fromEntries(SETTINGS.map(([key]) => [key, form[key]]));
    show(await call('/api/admin/payouts', { method: 'PATCH', body: JSON.stringify(changes) }, 'Guardamos las reglas. Se usan desde la próxima venta.'));
  }

  /** Steps that move money ask once more in the same place. */
  const button = (key, label, action, className = styles.tab) => (
    asking === key
      ? <button key={key} type="button" className={styles.danger} disabled={busy} onClick={action}>Confirmar: {label.toLowerCase()}</button>
      : <button key={key} type="button" className={className} disabled={busy} onClick={() => setAsking(key)}>{label}</button>
  );

  const message = notice && <p role={notice.isError ? 'alert' : 'status'} className={notice.isError ? styles.error : undefined}>{notice.text}</p>;
  if (!data) return <AdminLayout title="Pagos y reembolsos"><div className={styles.page}>{message || <p>Cargando...</p>}</div></AdminLayout>;

  return (
    <AdminLayout title="Pagos y reembolsos">
      <div className={styles.page}>
        {message}
        <section className={styles.card}>
          <h2>Conexión</h2>
          <p>{data.isOpenpayConfigured ? 'Openpay tiene claves: la tienda puede cobrar.' : 'Faltan las claves de Openpay: la tienda todavía no puede cobrar.'}</p>
          <p>
            {data.provider === 'openpay'
              ? 'Los pagos a vendedores salen solos por SPEI en los días de pago.'
              : 'Los pagos a vendedores se listan aquí y tú los transfieres. Para que salgan solos, pon PAYOUT_PROVIDER=openpay.'}
          </p>
        </section>

        {data.refunds.length > 0 && (
          <section className={styles.card}>
            <h2>Reembolsos pendientes</h2>
            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead><tr><th>Pedido</th><th>Comprador</th><th>Monto</th><th>Estado</th><th>Acciones</th></tr></thead>
                <tbody>
                  {data.refunds.map((refund) => (
                    <tr key={refund.id}>
                      <td>{refund.order_number}<br /><small>Cargo {refund.provider_id}</small></td>
                      <td>{refund.customer_name}<br /><small>{refund.customer_email}</small></td>
                      <td>{formatMoney(refund.amount)}</td>
                      <td>{REFUND_LABELS[refund.status]}{refund.error && <><br /><small>{refund.error}</small></>}</td>
                      <td>
                        <div className={styles.actions}>
                          {refund.status !== 'pending' && button(`done-${refund.id}`, 'Ya se devolvió', () => resolve('refunds', refund.id, 'done'))}
                          {refund.status !== 'manual' && button(`retry-${refund.id}`, 'Reintentar', () => resolve('refunds', refund.id, 'retry'))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section className={styles.card}>
          <h2>Saldos de vendedores</h2>
          {data.balances.length === 0 && <p>Nadie tiene saldo por ahora.</p>}
          {data.balances.length > 0 && (
            <>
              <div className={styles.tableWrapper}>
                <table className={styles.table}>
                  <thead><tr><th>Vendedor</th><th>Saldo</th><th>Estado</th></tr></thead>
                  <tbody>
                    {data.balances.map((seller) => (
                      <tr key={seller.id}><td>{seller.display_name}</td><td>{formatMoney(seller.available)}</td><td>{getBlock(seller)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <br />
              {button('run', 'Pagar ahora', async () => show(await call('/api/admin/payouts', { method: 'POST' }, 'Listo. Revisa el estado de cada pago abajo.')), styles.button)}
            </>
          )}
        </section>

        <section className={styles.card}>
          <h2>Pagos a vendedores</h2>
          {data.payouts.length === 0 && <p>Todavía no hay pagos.</p>}
          {data.payouts.length > 0 && (
            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead><tr><th>Vendedor</th><th>Monto</th><th>CLABE</th><th>Estado</th><th>Acciones</th></tr></thead>
                <tbody>
                  {data.payouts.map((payout) => (
                    <tr key={payout.id}>
                      <td>{payout.vendor_name}<br /><small>{formatDateTime(payout.created_at)}</small></td>
                      <td>{formatMoney(payout.amount)}</td>
                      <td>{payout.clabe}<br /><small>{payout.holder_name}</small></td>
                      <td>{PAYOUT_LABELS[payout.status]}{payout.error && <><br /><small>{payout.error}</small></>}</td>
                      <td>
                        {['pending', 'sending'].includes(payout.status) && (
                          <div className={styles.actions}>
                            {button(`paid-${payout.id}`, 'Ya lo transferí', () => resolve('payouts', payout.id, 'paid'))}
                            {payout.provider === 'openpay' && button(`retry-${payout.id}`, 'Reintentar', () => resolve('payouts', payout.id, 'retry'))}
                            {button(`cancel-${payout.id}`, 'Devolver al saldo', () => resolve('payouts', payout.id, 'cancel'))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <form className={styles.card} onSubmit={handleSettings}>
          <h2>Reglas</h2>
          <div className={styles.fields}>
            {SETTINGS.map(([key, label]) => (
              <div key={key}>
                <label htmlFor={key}>{label}</label>
                <input id={key} inputMode="decimal" required value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} />
              </div>
            ))}
          </div>
          <p>Las retenciones empiezan en 0. Cámbialas cuando tu contador te diga si aplican y cuánto.</p>
          <button type="submit" className={styles.button} disabled={busy}>Guardar reglas</button>
        </form>
      </div>
    </AdminLayout>
  );
}
