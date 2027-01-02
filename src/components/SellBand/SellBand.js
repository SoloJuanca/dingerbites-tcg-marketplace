import Link from 'next/link';
import styles from './SellBand.module.css';

export default function SellBand({ gameName = '' }) {
  return (
    <section className={styles.section}>
      <div className="container">
        <div className={styles.band}>
          <div>
            <h2 className={styles.title}>
              ¿Tienes cartas{gameName && ` de ${gameName}`} que ya no usas?
            </h2>
            <p>Abre tu tienda en el marketplace. Revisamos a cada vendedor antes de que publique.</p>
          </div>
          <Link href="/vender" className={styles.button}>Quiero vender</Link>
        </div>
      </div>
    </section>
  );
}
