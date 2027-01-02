'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useCart } from '../../../lib/CartContext';
import { useAuth } from '../../../lib/AuthContext';
import { trackPurchase } from '../../../lib/analytics';
import { formatDateTime, formatMoney } from '../../../lib/format';
import OrderConfirmation from '../../../components/OrderConfirmation/OrderConfirmation';
import styles from './success.module.css';

const POLL_MS = { card: 3000, spei: 15000 };
// After this, the card page is still waiting for the bank: stop asking and say so.
const CARD_WAIT_MS = 2 * 60 * 1000;

function Message({ title, children }) {
  return <div className={styles.stateWrap}><h1 className={styles.stateTitle}>{title}</h1>{children}</div>;
}

function SpeiInstructions({ payment }) {
  const { spei, order, expires_at: expiresAt } = payment;
  const rows = [
    ['Monto exacto', formatMoney(order.total_amount)],
    ['CLABE', spei.clabe],
    ['Banco', spei.bank],
    ['Concepto', spei.reference],
    ['Referencia', spei.agreement]
  ].filter(([, value]) => value);
  return (
    <Message title="Transfiere para completar tu pedido">
      <p className={styles.stateText}>Tienes hasta el {formatDateTime(expiresAt)}</p>
      <dl className={styles.spei}>
        {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <a href={spei.receipt_url} target="_blank" rel="noopener noreferrer" className={styles.link}>Ver instrucciones para tu banco</a>
      <p className={styles.stateText}>Esta página se actualiza sola cuando llega tu pago. También te enviamos estos datos por correo.</p>
    </Message>
  );
}

function PaymentResult() {
  const params = useSearchParams();
  const orderId = params.get('pedido');
  const key = params.get('clave');
  const { clearCart } = useCart();
  const { isAuthenticated, apiRequest } = useAuth();
  const [payment, setPayment] = useState(null);
  const [problem, setProblem] = useState('');
  const trackedRef = useRef(false);

  useEffect(() => {
    let timer;
    let isCurrent = true;
    const startedAt = Date.now();

    async function check() {
      let data = null;
      try {
        const response = await fetch(`/api/checkout/status?${new URLSearchParams({ pedido: orderId, clave: key })}`, { cache: 'no-store' });
        if (response.status === 404) {
          if (isCurrent) setProblem('not_found');
          return;
        }
        if (response.ok) data = await response.json();
      } catch {
        // No connection for a moment: the next try may work.
      }
      if (!isCurrent) return;
      if (data) setPayment(data);
      if (data && data.status !== 'pending') return;
      if (data?.method !== 'spei' && Date.now() - startedAt > CARD_WAIT_MS) {
        setProblem('slow');
        return;
      }
      timer = setTimeout(check, POLL_MS[data?.method] || POLL_MS.card);
    }
    check();
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [orderId, key]);

  // The order exists: with SPEI the cart is done as soon as the buyer has where to transfer.
  const isDone = payment?.status === 'paid' || (payment?.status === 'pending' && payment.method === 'spei');
  useEffect(() => {
    if (!isDone) return;
    clearCart();
    if (isAuthenticated) apiRequest('/api/cart', { method: 'DELETE' }).catch(() => {});
  }, [isDone, isAuthenticated]);

  useEffect(() => {
    if (payment?.status !== 'paid' || trackedRef.current) return;
    trackedRef.current = true;
    // Reloading the page must not count the sale twice.
    const mark = `purchase:${orderId}`;
    if (!sessionStorage.getItem(mark)) {
      sessionStorage.setItem(mark, '1');
      trackPurchase(payment.order);
    }
  }, [payment?.status]);

  if (problem === 'not_found') {
    return <Message title="No encontramos este pedido"><Link href="/cart" className={styles.link}>Ir al carrito</Link></Message>;
  }
  if (payment?.status === 'paid') {
    return (
      <OrderConfirmation
        orderNumber={payment.order.order_number}
        customerName={payment.order.customer_name}
        total={payment.order.total_amount}
        method={payment.method}
        orderUrl={`/orders/${orderId}?${new URLSearchParams({ clave: key })}`}
      />
    );
  }
  if (payment?.status === 'failed' || payment?.status === 'expired') {
    return (
      <Message title={payment.status === 'failed' ? 'No se completó el pago' : 'Se acabó el tiempo para pagar'}>
        <p className={styles.stateText}>Tus cartas siguen en el carrito si no las quitaste. Puedes intentarlo otra vez.</p>
        <Link href="/checkout" className={styles.link}>Volver a intentar</Link>
      </Message>
    );
  }
  if (payment?.spei) return <SpeiInstructions payment={payment} />;
  if (problem === 'slow') {
    return (
      <Message title="Tu banco todavía no confirma el pago">
        <p className={styles.stateText}>Te avisaremos por correo cuando se confirme. Si no terminaste de pagar, puedes volver a intentarlo.</p>
        <Link href="/checkout" className={styles.link}>Volver al checkout</Link>
      </Message>
    );
  }
  return <Message title="Confirmando tu pago..."><p className={styles.stateText}>Esto solo toma unos segundos.</p></Message>;
}

export default function CheckoutSuccessPage() {
  return <div className={styles.page}><Suspense fallback={null}><PaymentResult /></Suspense></div>;
}
