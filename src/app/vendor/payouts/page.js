'use client';

import { useEffect, useState } from 'react';
import VendorLayout from '../../../components/vendor/VendorLayout/VendorLayout';
import { useAuth } from '../../../lib/AuthContext';
import { formatDateTime, formatDays, formatMoney } from '../../../lib/format';
import { LEDGER_LABELS, PAYOUT_LABELS } from '../../../lib/payoutLabels';
import vendorStyles from '../vendor.module.css';
import styles from '../money.module.css';

const EMPTY = { clabe: '', holder_name: '', password: '' };

export default function VendorPayoutsPage() {
  const { apiRequest, isAuthenticated } = useAuth();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [isEditing, setIsEditing] = useState(false);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  async function request(options) {
    setBusy(true);
    setNotice(null);
    try {
      const response = await apiRequest('/api/vendor/payouts', options);
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setData((current) => ({ ...current, ...body }));
      return true;
    } catch (error) {
      setNotice({ isError: true, text: error.message || 'Algo salió mal. Intenta de nuevo.' });
      return false;
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (isAuthenticated) request();
  }, [isAuthenticated]);

  async function handleSave(event) {
    event.preventDefault();
    if (!(await request({ method: 'PUT', body: JSON.stringify(form) }))) return;
    setForm(EMPTY);
    setIsEditing(false);
    setNotice({ text: 'Guardamos tu cuenta.' });
  }

  const field = (key) => ({ id: key, required: true, value: form[key], onChange: (event) => setForm({ ...form, [key]: event.target.value }) });
  const message = notice && (
    <div role={notice.isError ? 'alert' : 'status'} className={notice.isError ? vendorStyles.alert : vendorStyles.success}>{notice.text}</div>
  );

  if (!data) return <VendorLayout><section className={vendorStyles.page}><h1>Pagos</h1>{message || <p>Cargando...</p>}</section></VendorLayout>;
  const { balance, account, payouts, entries } = data;

  return (
    <VendorLayout>
      <section className={vendorStyles.page}>
        <h1>Pagos</h1>
        {message}
        <div className={styles.totals}>
          <div className={styles.card}>
            <h2>Tu saldo</h2>
            <span className={styles.amount}>{formatMoney(balance.available)}</span>
            <p>Lo enviamos por SPEI los días {formatDays(data.payout_days)} de cada mes, desde {formatMoney(data.payout_min_amount)}.</p>
          </div>
          <div className={styles.card}>
            <h2>Por liberar</h2>
            <span className={styles.amount}>{formatMoney(balance.upcoming)}</span>
            <p>Ventas que faltan por entregarse o siguen en sus días de espera. Ya sin la comisión del {data.fee_percent}%.</p>
          </div>
        </div>

        <div className={styles.card}>
          <h2>Cuenta donde recibes tus pagos</h2>
          {account && (
            <p>
              CLABE {account.clabe}, a nombre de {account.holder_name}.
              {account.usable_at && ` Por seguridad, la usaremos desde el ${formatDateTime(account.usable_at)}.`}
            </p>
          )}
          {account && !isEditing && <button type="button" className={vendorStyles.buttonSecondary} onClick={() => setIsEditing(true)}>Cambiar cuenta</button>}
          {(!account || isEditing) && (
            <form className={vendorStyles.form} onSubmit={handleSave}>
              {account && <p>Una cuenta nueva espera 3 días antes de recibir dinero. Te avisaremos del cambio por correo.</p>}
              <div className={vendorStyles.field}><label htmlFor="clabe">CLABE, 18 dígitos</label><input {...field('clabe')} inputMode="numeric" autoComplete="off" maxLength={24} /></div>
              <div className={vendorStyles.field}><label htmlFor="holder_name">Titular, como aparece en el banco</label><input {...field('holder_name')} maxLength={80} /></div>
              <div className={vendorStyles.field}><label htmlFor="password">Tu contraseña de Dingerbites</label><input {...field('password')} type="password" autoComplete="current-password" /></div>
              <div className={vendorStyles.actions}>
                <button type="submit" className={vendorStyles.button} disabled={busy}>{busy ? 'Guardando...' : 'Guardar cuenta'}</button>
                {account && <button type="button" className={vendorStyles.buttonSecondary} onClick={() => setIsEditing(false)}>Volver</button>}
              </div>
            </form>
          )}
        </div>

        <div className={styles.card}>
          <h2>Pagos enviados</h2>
          {payouts.length === 0 && <p>Todavía no te hemos enviado pagos.</p>}
          <ul className={styles.movements}>
            {payouts.map((payout) => (
              <li key={payout.id}>
                <span>{PAYOUT_LABELS[payout.status]}<br /><small>{formatDateTime(payout.paid_at || payout.created_at)}, {payout.clabe}</small></span>
                <strong>{formatMoney(payout.amount)}</strong>
              </li>
            ))}
          </ul>
        </div>

        <div className={styles.card}>
          <h2>Movimientos</h2>
          {entries.length === 0 && <p>Aquí verás cada venta, comisión y pago.</p>}
          <ul className={styles.movements}>
            {entries.map((entry) => (
              <li key={entry.id}>
                <span>{LEDGER_LABELS[entry.type]}<br /><small>{formatDateTime(entry.created_at)}{entry.order_number && `, pedido ${entry.order_number}`}</small></span>
                <strong>{formatMoney(entry.amount)}</strong>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </VendorLayout>
  );
}
