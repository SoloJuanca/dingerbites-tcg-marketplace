import Header from '../components/Header/Header';
import Footer from '../components/Footer/Footer';
import HomeProductSection from '../components/HomeProductSection/HomeProductSection';
import { searchCards } from '../lib/search/catalogSearch';
import Link from 'next/link';
import styles from './page.module.css';

export const revalidate = 0;

export default async function Home() {
  const [newest, popular] = await Promise.all([
    searchCards({ sortBy: 'newest', limit: 8, inStockOnly: true }),
    searchCards({ sortBy: 'price_asc', limit: 8, inStockOnly: true })
  ]);

  return (
    <>
      <Header />
      <main>
        <section className={styles.hero}>
          <div className={styles.heroInner}>
            <h1>Marketplace TCG Dingerbites</h1>
            <p>Compra cartas de Dingerbites y vendedores verificados. Dingerbites primero, luego el mejor precio.</p>
            <div className={styles.heroActions}>
              <Link href="/catalog" className={styles.primaryBtn}>Explorar catálogo</Link>
              <Link href="/auth/register?vendor=1" className={styles.secondaryBtn}>Vender en el marketplace</Link>
            </div>
          </div>
        </section>
        <HomeProductSection title="Novedades TCG" products={newest.products} viewAllHref="/catalog?sortBy=newest" />
        <HomeProductSection title="Mejores precios" products={popular.products} viewAllHref="/catalog?sortBy=price_asc" />
      </main>
      <Footer />
    </>
  );
}
