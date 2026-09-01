import VendorLayout from '../../components/vendor/VendorLayout/VendorLayout';
import styles from './vendor.module.css';

export default function VendorDashboardPage() {
  return (
    <VendorLayout>
      <section className={styles.page}>
        <h1>Dashboard vendedor</h1>
        <p>Gestiona verificación Stripe, dirección de origen, ofertas TCG y pedidos.</p>
        <div className={styles.grid}>
          <a href="/vendor/onboarding" className={styles.card}>Completar Stripe Connect</a>
          <a href="/vendor/ship-from" className={styles.card}>Configurar dirección de origen</a>
          <a href="/vendor/listings/create" className={styles.card}>Publicar carta TCG</a>
          <a href="/vendor/orders" className={styles.card}>Ver pedidos</a>
        </div>
      </section>
    </VendorLayout>
  );
}
