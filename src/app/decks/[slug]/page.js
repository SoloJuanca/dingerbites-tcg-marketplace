import { cache } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Header from '../../../components/Header/Header';
import Footer from '../../../components/Footer/Footer';
import DeckToCart from '../../../components/DeckToCart/DeckToCart';
import { getPublishedDeck } from '../../../lib/db/decks';
import { getDeckGame } from '../../../lib/decks/games';
import styles from '../decks.module.css';

export const dynamic = 'force-dynamic';

const getDeck = cache(getPublishedDeck);

export async function generateMetadata({ params }) {
  const deck = await getDeck((await params).slug);
  if (!deck) return {};
  return {
    title: `${deck.name} (${getDeckGame(deck.game).name})`,
    description: deck.description || `Lista de ${deck.name} y quién vende cada carta.`
  };
}

export default async function DeckPage({ params }) {
  const deck = await getDeck((await params).slug);
  if (!deck) notFound();
  const game = getDeckGame(deck.game);

  return (
    <>
      <Header />
      <main className={styles.page}>
        <Link href={`/decks?juego=${game.slug}`} className={styles.back}>Decks de {game.name}</Link>
        <h1 className={styles.title}>{deck.name}</h1>
        {deck.description && <p className={styles.intro}>{deck.description}</p>}
        <pre className={styles.list}>{deck.list}</pre>
        {deck.source_url && (
          <p className={styles.hint}>
            <a href={deck.source_url} target="_blank" rel="noopener noreferrer nofollow">Ver la fuente de este deck</a>
          </p>
        )}
        <DeckToCart game={deck.game} list={deck.list} />
      </main>
      <Footer />
    </>
  );
}
