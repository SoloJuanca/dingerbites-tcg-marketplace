'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useCart } from '../../lib/CartContext';
import { useAuth } from '../../lib/AuthContext';
import StripeEmbeddedPayment from '../StripeEmbeddedPayment/StripeEmbeddedPayment';
import styles from './MarketplaceCheckout.module.css';

export default function MarketplaceCheckout() {
  const { items, getTotalPrice, clearCart } = useCart();
  const { user, token } = useAuth();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [checkoutData, setCheckoutData] = useState(null);
  const [activePiIndex, setActivePiIndex] = useState(0);
  const [form, setForm] = useState({
    customer_name: user ? `${user.first_name} ${user.last_name}` : '',
    customer_email: user?.email || '',
    street: '',
    city: '',
    state: '',
    postal_code: '',
    phone: ''
  });

  async function startCheckout() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/checkout/payment-intent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          items: items.map((item) => ({
            offer_id: item.offer_id || item.id,
            tcg_product_id: item.tcg_product_id,
            card_name: item.name,
            quantity: item.quantity
          })),
          customer_name: form.customer_name,
          customer_email: form.customer_email,
          shipping_address: {
            name: form.customer_name,
            email: form.customer_email,
            phone: form.phone,
            street: form.street,
            city: form.city,
            state: form.state,
            postal_code: form.postal_code,
            country: 'MX'
          }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Checkout failed');
      setCheckoutData(data);
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const paymentIntents = checkoutData?.payment_intents || [];
  const currentPi = paymentIntents[activePiIndex];
  const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;

  if (!items?.length && step === 1) {
    return (
      <div className={styles.empty}>
        <p>Tu carrito está vacío.</p>
        <Link href="/catalog">Ir al catálogo</Link>
      </div>
    );
  }

  return (
    <div className={styles.wrap}>
      <h1>Checkout marketplace</h1>
      {step === 1 && (
        <div className={styles.grid}>
          <form className={styles.form} onSubmit={(e) => { e.preventDefault(); startCheckout(); }}>
            {['customer_name', 'customer_email', 'phone', 'street', 'city', 'state', 'postal_code'].map((field) => (
              <label key={field} className={styles.field}>
                {field}
                <input
                  required
                  value={form[field]}
                  onChange={(e) => setForm({ ...form, [field]: e.target.value })}
                />
              </label>
            ))}
            {error && <p className={styles.error}>{error}</p>}
            <button type="submit" className={styles.button} disabled={loading}>
              {loading ? 'Preparando pago...' : 'Continuar al pago'}
            </button>
          </form>
          <aside className={styles.summary}>
            <h2>Resumen</h2>
            {items.map((item) => (
              <div key={item.id} className={styles.line}>
                <span>{item.name} x{item.quantity}</span>
                <span>${(item.price * item.quantity).toFixed(2)}</span>
              </div>
            ))}
            <strong>Subtotal: ${getTotalPrice().toFixed(2)} MXN</strong>
            <p className={styles.note}>El envío se cotiza por vendedor al confirmar.</p>
          </aside>
        </div>
      )}
      {step === 2 && currentPi && publishableKey && (
        <div className={styles.paymentBox}>
          <p>Pago {activePiIndex + 1} de {paymentIntents.length}</p>
          <StripeEmbeddedPayment
            clientSecret={currentPi.client_secret}
            publishableKey={publishableKey}
            returnPath={`/checkout/success?order=${checkoutData.order_number}&pi=${activePiIndex}&total=${paymentIntents.length}`}
          />
          {error && <p className={styles.error}>{error}</p>}
        </div>
      )}
    </div>
  );
}
