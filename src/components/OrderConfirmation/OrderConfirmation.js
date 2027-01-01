'use client';

import Link from 'next/link';
import { useAuth } from '../../lib/AuthContext';
import Header from '../Header/Header';
import Footer from '../Footer/Footer';
import styles from './OrderConfirmation.module.css';

function formatPrice(price) {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(price);
}

export default function OrderConfirmation({ orderNumber, customerName, total }) {
  const { isAuthenticated } = useAuth();

  return (
    <>
      <Header />
      <div className={styles.confirmationContainer}>
        <div className={styles.confirmationCard}>
          <div className={styles.successIcon}>
            <div className={styles.checkmark}>
              <span className="material-symbols-outlined" style={{ fontSize: 48 }}>check</span>
            </div>
          </div>

          <h1 className={styles.title}>¡Pedido Confirmado!</h1>
          <p className={styles.subtitle}>Gracias {customerName}, recibimos tu pedido.</p>

          <div className={styles.orderDetails}>
            <div className={styles.orderNumber}>
              <span className={styles.label}>Número de Orden:</span>
              <span className={styles.value}>{orderNumber}</span>
            </div>
            <div className={styles.detailRow}>
              <span className={styles.label}>Total:</span>
              <span className={styles.total}>{formatPrice(total)}</span>
            </div>
            <div className={styles.detailRow}>
              <span className={styles.label}>Método de Pago:</span>
              <span className={styles.value}>Tarjeta (Stripe)</span>
            </div>
          </div>

          <div className={styles.nextSteps}>
            <h3>¿Qué sigue?</h3>
            <ul>
              <li>Cada vendedor prepara y envía su parte del pedido por separado.</li>
              <li>Tu tarjeta queda autorizada y se cobra cuando el vendedor envía.</li>
              {isAuthenticated && <li>Puedes seguir el estado de tu pedido en tu perfil.</li>}
            </ul>
          </div>

          <div className={styles.actions}>
            {isAuthenticated && (
              <Link href="/profile?tab=orders" className={styles.primaryButton}>
                Ver Mis Ordenes
              </Link>
            )}
            <Link href="/" className={isAuthenticated ? styles.secondaryButton : styles.primaryButton}>
              Continuar Comprando
            </Link>
          </div>
        </div>
      </div>
      <Footer />
    </>
  );
}
