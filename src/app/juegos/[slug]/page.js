import Link from 'next/link';
import { notFound } from 'next/navigation';
import Header from '../../../components/Header/Header';
import Footer from '../../../components/Footer/Footer';
import GameCards from '../../../components/GameCards/GameCards';
import HomeProductSection from '../../../components/HomeProductSection/HomeProductSection';
import { getGameBySlug, getGameCatalogHref, getGameHref } from '../../../lib/games';
import { getGameLanding } from '../../../lib/gameLanding';
import styles from '../juegos.module.css';

// Prices and stock come from the database on every visit, never while building the site.
export const dynamic = 'force-dynamic';

const HERO_CARDS = 3;

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const game = getGameBySlug(slug);
  if (!game) return {};

  const title = `Cartas de ${game.name} en México`;
  const description = `${game.tagline} Compra cartas sueltas y producto sellado de ${game.fullName} en pesos mexicanos.`;
  return {
    title,
    description,
    alternates: { canonical: getGameHref(game) },
    openGraph: { title, description, url: getGameHref(game), locale: 'es_MX', type: 'website' },
    twitter: { card: 'summary', title, description }
  };
}

/** The page still explains the game and links to the catalog when the database does not answer. */
async function loadLanding(game) {
  try {
    return await getGameLanding(game);
  } catch (error) {
    console.error(`Landing page of ${game.slug} without cards:`, error);
    return null;
  }
}

export default async function GamePage({ params }) {
  const { slug } = await params;
  const game = getGameBySlug(slug);
  if (!game) notFound();

  const landing = await loadLanding(game);
  const cards = landing?.cards || [];
  const sets = landing?.sets || [];
  const heroImages = cards.filter((card) => card.image).slice(0, HERO_CARDS);

  return (
    <>
      <Header />
      <main style={{ '--game-from': game.colors.from, '--game-to': game.colors.to }}>
        <section className={styles.hero}>
          <div className={`container ${styles.heroInner}`}>
            <div className={styles.heroText}>
              <h1 className={styles.heroTitle}>{game.fullName}</h1>
              <p className={styles.heroTagline}>{game.tagline}</p>
              <form action="/catalog" className={styles.search} role="search">
                <input type="hidden" name="tcgCategoryId" value={game.tcgCategoryIds.join(',')} />
                <input type="hidden" name="inStockOnly" value="false" />
                <input
                  type="search"
                  name="q"
                  required
                  className={styles.searchInput}
                  placeholder="Busca una carta"
                  aria-label={`Buscar cartas de ${game.name}`}
                />
                <button type="submit" className={styles.searchButton}>Buscar</button>
              </form>
              {landing?.hasOffers && (
                <Link href={getGameCatalogHref(game)} className={styles.heroLink}>
                  Ver todo lo que está a la venta
                </Link>
              )}
            </div>
            {heroImages.length === HERO_CARDS && (
              <div className={styles.heroCards} aria-hidden="true">
                {heroImages.map((card) => (
                  <img key={card.id} src={card.image} alt="" className={styles.heroCard} />
                ))}
              </div>
            )}
          </div>
        </section>

        {landing?.hasOffers ? (
          <HomeProductSection
            title="Recién llegadas"
            products={cards}
            viewAllHref={getGameCatalogHref(game)}
          />
        ) : (
          <HomeProductSection
            title={`Cartas de ${game.name}`}
            subtitle={cards.length > 0 ? 'Todavía nadie vende cartas de este juego.' : undefined}
            products={cards}
            viewAllHref={getGameCatalogHref(game, { inStockOnly: 'false' })}
            emptyMessage={
              landing
                ? `Pronto verás aquí las cartas de ${game.name}.`
                : 'No pudimos cargar las cartas. Intenta de nuevo en unos minutos.'
            }
          />
        )}

        {landing?.sealed.length > 0 && (
          <HomeProductSection
            title="Producto sellado"
            products={landing.sealed}
            viewAllHref={getGameCatalogHref(game, { condition: 'SEALED' })}
          />
        )}

        {sets.length > 0 && (
          <section className={styles.section}>
            <div className="container">
              <h2 className={styles.sectionTitle}>Sets más recientes</h2>
              <ul className={styles.sets}>
                {sets.map((set) => (
                  <li key={set.id}>
                    <Link
                      href={getGameCatalogHref(game, { tcgGroupId: set.id, inStockOnly: 'false' })}
                      className={styles.set}
                    >
                      <span className={styles.setName}>{set.name}</span>
                      <span className={styles.setCount}>
                        {set.count.toLocaleString('es-MX')} {set.count === 1 ? 'producto' : 'productos'}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        <section className={styles.section}>
          <div className="container">
            <h2 className={styles.sectionTitle}>Qué lleva un mazo de {game.name}</h2>
            <dl className={styles.deck}>
              {game.deck.map(({ amount, label }) => (
                <div key={label} className={styles.deckItem}>
                  <dt className={styles.deckAmount}>{amount}</dt>
                  <dd>{label}</dd>
                </div>
              ))}
            </dl>
            <p className={styles.deckNote}>{game.deckNote}</p>
          </div>
        </section>

        <section className={styles.section}>
          <div className="container">
            <div className={styles.sell}>
              <div>
                <h2 className={styles.sellTitle}>¿Tienes cartas de {game.name} que ya no usas?</h2>
                <p>Crea tu cuenta de vendedor y publícalas en el marketplace.</p>
              </div>
              <Link href="/auth/register?vendor=1" className={styles.sellButton}>Quiero vender</Link>
            </div>
          </div>
        </section>

        <GameCards title="Otros juegos" exclude={game.slug} />

        <p className={`container ${styles.legal}`}>
          {game.fullName} y sus imágenes pertenecen a sus dueños. Dingerbites no está afiliado a {game.owner}.
        </p>
      </main>
      <Footer />
    </>
  );
}
