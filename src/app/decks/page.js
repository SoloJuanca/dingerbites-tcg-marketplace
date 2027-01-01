import Link from 'next/link';
import Header from '../../components/Header/Header';
import Footer from '../../components/Footer/Footer';
import { listPublishedDecks } from '../../lib/db/decks';
import { DECK_GAMES, getDeckGame } from '../../lib/decks/games';
import DeckUploader from './DeckUploader';
import styles from './decks.module.css';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Llena tu carrito desde un deck',
  description: 'Pega tu deck de Riftbound, Pokémon, One Piece o Magic y encuentra quién vende cada carta.'
};

export default async function DecksPage({ searchParams }) {
  const { juego } = await searchParams;
  const game = getDeckGame(juego) || DECK_GAMES[0];
  const decks = await listPublishedDecks(game.slug);

  return (
    <>
      <Header />
      <main className={styles.page}>
        <h1 className={styles.title}>Llena tu carrito desde un deck</h1>
        <p className={styles.intro}>Pega o sube tu lista y buscamos quién vende cada carta. Tú decides qué se agrega.</p>

        <nav className={styles.games} aria-label="Juego">
          {DECK_GAMES.map(({ slug, name }) => (
            <Link
              key={slug}
              href={`/decks?juego=${slug}`}
              aria-current={slug === game.slug ? 'page' : undefined}
              className={slug === game.slug ? styles.gameActive : styles.game}
            >
              {name}
            </Link>
          ))}
        </nav>

        <DeckUploader key={game.slug} game={game} />

        {decks.length > 0 && (
          <section>
            <h2 className={styles.subtitle}>Decks de {game.name} para empezar</h2>
            <ul className={styles.decks}>
              {decks.map((deck) => (
                <li key={deck.slug}>
                  <Link href={`/decks/${deck.slug}`} className={styles.deck}>
                    <h3>{deck.name}</h3>
                    {deck.description && <p>{deck.description}</p>}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      <Footer />
    </>
  );
}
