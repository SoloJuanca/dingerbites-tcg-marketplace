import VendorLayout from '../../components/vendor/VendorLayout/VendorLayout';
import styles from './vendor.module.css';

export default function VendorDashboardPage() {
  return (
    <VendorLayout>
      <section className={styles.page}>
        <h1>Dashboard vendedor</h1>
        <p>Para publicar, primero completa tu solicitud y espera la aprobación.</p>
        <div className={styles.grid}>
          <a href="/vendor/onboarding" className={styles.card}>Ver mi solicitud</a>
          <a href="/vendor/ship-from" className={styles.card}>Configurar dirección de origen</a>
          <a href="/vendor/listings/create" className={styles.card}>Publicar carta TCG</a>
          <a href="/vendor/orders" className={styles.card}>Ver pedidos</a>
          <a href="/vendor/payouts" className={styles.card}>Ver mi saldo y pagos</a>
        </div>
      </section>
    </VendorLayout>
  );
}
