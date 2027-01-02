import { cache } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Header from '../../../components/Header/Header';
import Footer from '../../../components/Footer/Footer';
import DeckToCart from '../../../components/DeckToCart/DeckToCart';
import DeckView from '../../../components/DeckView/DeckView';
import TopDeckCredit from '../../../components/TopDeckCredit/TopDeckCredit';
import { getDeckView, getPublishedDeck } from '../../../lib/db/decks';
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
  const view = await getDeckView(deck.game, deck.list);

  return (
    <>
      <Header />
      <main className={styles.page}>
        <Link href={`/decks?juego=${game.slug}`} className={styles.back}>Decks de {game.name}</Link>
        {deck.partner_slug && (
          <p>Compartido por <Link href={`/partners/${deck.partner_slug}`} className={styles.back}>{deck.partner_name}</Link></p>
        )}
        <DeckView view={view} deck={deck} heading="h1" />
        {deck.description && <p className={styles.intro}>{deck.description}</p>}
        {deck.source_url && (
          <p className={styles.hint}>
            <a href={deck.source_url} target="_blank" rel="noopener noreferrer nofollow">Ver la fuente de este deck</a>
          </p>
        )}
        <TopDeckCredit decks={[deck]} />
        <h2 className={styles.subtitle}>Compra este deck</h2>
        <DeckToCart game={deck.game} list={deck.list} />
      </main>
      <Footer />
    </>
  );
}
