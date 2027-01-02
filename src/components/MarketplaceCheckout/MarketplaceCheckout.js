'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useCart } from '../../lib/CartContext';
import { useAuth } from '../../lib/AuthContext';
import { formatMoney } from '../../lib/format';
import styles from './MarketplaceCheckout.module.css';

const FIELDS = [
  ['customer_name', 'Nombre completo', { autoComplete: 'name' }],
  ['customer_email', 'Correo', { type: 'email', autoComplete: 'email' }],
  ['phone', 'Teléfono, 10 dígitos', { type: 'tel', autoComplete: 'tel-national' }],
  ['street', 'Calle', { autoComplete: 'address-line1' }],
  ['number', 'Número exterior e interior', {}],
  ['district', 'Colonia', { autoComplete: 'address-line2' }],
  ['postal_code', 'Código postal', { inputMode: 'numeric', maxLength: 5, autoComplete: 'postal-code' }],
  ['city', 'Ciudad o municipio', { autoComplete: 'address-level2' }],
  ['state', 'Estado', { autoComplete: 'address-level1' }]
];

const METHODS = [
  ['card', 'Tarjeta', 'Pagas en la página segura de Openpay. Apartamos tus cartas 30 minutos.'],
  ['spei', 'Transferencia SPEI', 'Te damos una CLABE para transferir desde tu banco. Apartamos tus cartas 24 horas.']
];

export default function MarketplaceCheckout() {
  const { items, getTotalPrice } = useCart();
  const { user, token } = useAuth();
  const [form, setForm] = useState(Object.fromEntries(FIELDS.map(([key]) => [key, ''])));
  const [quote, setQuote] = useState(null);
  const [method, setMethod] = useState('card');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // The session loads after the first paint.
  useEffect(() => {
    if (!user) return;
    setForm((current) => ({
      ...current,
      customer_name: current.customer_name || `${user.first_name} ${user.last_name}`,
      customer_email: current.customer_email || user.email,
      phone: current.phone || user.phone || ''
    }));
  }, [user?.id]);

  // A total belongs to one cart: if the cart changes, it has to be asked again.
  const cartKey = items.map((item) => `${item.id}:${item.quantity}`).join();
  useEffect(() => setQuote(null), [cartKey]);

  async function post(url, extra) {
    setBusy(true);
    setError('');
    try {
      const { customer_name: customerName, customer_email: customerEmail, ...address } = form;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          items: items.map((item) => ({ offer_id: item.offer_id || item.id, quantity: item.quantity })),
          customer_name: customerName,
          customer_email: customerEmail,
          shipping_address: address,
          ...extra
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      return data;
    } catch (requestError) {
      setError(requestError.message || 'Algo salió mal. Intenta de nuevo.');
      setQuote(null);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function handleQuote(event) {
    event.preventDefault();
    setQuote(await post('/api/checkout/quote'));
  }

  async function handlePay() {
    const data = await post('/api/checkout', { method, expected_total: quote.total });
    if (data) window.location.assign(data.redirect_url);
  }

  if (!items?.length) {
    return (
      <div className={styles.empty}>
        <p>Tu carrito está vacío.</p>
        <Link href="/catalog">Ir al catálogo</Link>
      </div>
    );
  }

  return (
    <div className={styles.wrap}>
      <h1>Finalizar compra</h1>
      <div className={styles.grid}>
        {!quote && (
          <form className={styles.form} onSubmit={handleQuote}>
            <h2>¿A dónde enviamos tus cartas?</h2>
            {FIELDS.map(([key, label, props]) => (
              <label key={key} className={styles.field}>
                {label}
                <input required value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} {...props} />
              </label>
            ))}
            {error && <p role="alert" className={styles.error}>{error}</p>}
            <button type="submit" className={styles.button} disabled={busy}>{busy ? 'Calculando envío...' : 'Calcular envío'}</button>
          </form>
        )}

        {quote && (
          <section className={styles.form}>
            <h2>¿Cómo quieres pagar?</h2>
            <fieldset className={styles.methods}>
              <legend className={styles.note}>Envío a {form.street} {form.number}, {form.city}</legend>
              {METHODS.map(([key, label, help]) => (
                <label key={key} className={styles.method}>
                  <input type="radio" name="method" checked={method === key} onChange={() => setMethod(key)} />
                  <span><strong>{label}</strong><br /><span className={styles.note}>{help}</span></span>
                </label>
              ))}
            </fieldset>
            <div className={styles.actions}>
              <button type="button" className={styles.button} onClick={handlePay} disabled={busy}>
                {busy ? 'Abriendo el pago...' : `Pagar ${formatMoney(quote.total)}`}
              </button>
              <button type="button" className={styles.secondary} onClick={() => setQuote(null)} disabled={busy}>Cambiar dirección</button>
            </div>
          </section>
        )}

        <aside className={styles.summary}>
          <h2>Resumen</h2>
          {items.map((item) => (
            <div key={item.id} className={styles.line}>
              <span>{item.name} x{item.quantity}</span>
              <span>{formatMoney(item.price * item.quantity)}</span>
            </div>
          ))}
          <hr className={styles.divider} />
          <div className={styles.line}><span>Cartas</span><span>{formatMoney(quote ? quote.subtotal : getTotalPrice())}</span></div>
          {quote?.packages.map((pack) => (
            <div key={pack.vendor_name} className={styles.line}>
              <span>Envío de {pack.vendor_name}</span><span>{formatMoney(pack.shipping_amount)}</span>
            </div>
          ))}
          {quote
            ? <div className={styles.line}><strong>Total</strong><strong>{formatMoney(quote.total)}</strong></div>
            : <p className={styles.note}>Cada vendedor envía por separado. Verás el envío antes de pagar.</p>}
        </aside>
      </div>
    </div>
  );
}
