import Link from 'next/link';
import Header from '../components/Header/Header';
import Footer from '../components/Footer/Footer';
import Hero from '../components/Hero/Hero';
import GameCards from '../components/GameCards/GameCards';
import DeckBand from '../components/DeckBand/DeckBand';
import CommunityPosts from '../components/CommunityPosts/CommunityPosts';
import SellBand from '../components/SellBand/SellBand';
import HomeProductSection from '../components/HomeProductSection/HomeProductSection';
import HomeBannerCarousel from '../components/HomeBannerCarousel/HomeBannerCarousel';
import HomeReviews from '../components/HomeReviews/HomeReviews';
import { listBanners } from '../lib/db/banners';
import { listPublicPosts } from '../lib/db/partners';
import { listGeneralReviews } from '../lib/db/reviews';
import { searchCards } from '../lib/search/catalogSearch';
import styles from './home.module.css';

export const revalidate = 0;

const SCENE = {
  cards: [
    { motif: 'flame', color: 'pink' },
    { motif: 'crystal', color: 'mint' },
    { motif: 'star', color: 'yellow' }
  ]
};

/** One section without data must not take the whole page down. */
async function load(name, promise, fallback) {
  try {
    return await promise;
  } catch (error) {
    console.error(`Home page without ${name}:`, error);
    return fallback;
  }
}

export default async function Home() {
  const [newest, cheapest, banners, posts, { reviews }] = await Promise.all([
    load('new cards', searchCards({ sortBy: 'newest', limit: 8 }), { products: [] }),
    load('best prices', searchCards({ sortBy: 'price_asc', limit: 8 }), { products: [] }),
    load('banners', listBanners({ onlyVisible: true }), []),
    load('partner posts', listPublicPosts({ limit: 3 }), []),
    load('reviews', listGeneralReviews({ limit: 12 }), { reviews: [] })
  ]);

  return (
    <>
      <Header />
      <main>
        <Hero
          title="Encuentra la carta que te falta"
          text="Compra a Dingerbites y a tiendas revisadas por nuestro equipo, todo en un solo carrito."
          scene={SCENE}
        >
          <div className={styles.actions}>
            <Link href="/catalog" className={styles.primary}>Explorar catálogo</Link>
            <Link href="/vender" className={styles.secondary}>Vender mis cartas</Link>
          </div>
        </Hero>
        {banners.length > 0 && <HomeBannerCarousel banners={banners} />}
        <GameCards title="Elige tu juego" />
        <HomeProductSection
          title="Recién llegadas"
          products={newest.products}
          viewAllHref="/catalog?sortBy=newest"
          emptyMessage="Pronto verás aquí las primeras cartas a la venta."
        />
        <DeckBand />
        {cheapest.products.length > 0 && (
          <HomeProductSection
            title="Mejores precios"
            products={cheapest.products}
            viewAllHref="/catalog?sortBy=price_asc"
          />
        )}
        <CommunityPosts posts={posts} />
        <SellBand />
        <HomeReviews reviews={reviews} />
      </main>
      <Footer />
    </>
  );
}
