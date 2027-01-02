import Link from 'next/link';
import { formatDeckDate, formatPlacing } from '../../lib/decks/labels';
import styles from './decks.module.css';

/** A deck in a list: its main card, where it was played and who shared it. */
export default function DeckLink({ deck, showPartner = true }) {
  return (
    <Link href={`/decks/${deck.slug}`} className={styles.deck}>
      {deck.cover
        ? <img src={deck.cover} alt="" width={80} height={112} loading="lazy" className={styles.cover} />
        : <span className={styles.cover} />}
      <div>
        <h3>{deck.name}</h3>
        {showPartner && deck.partner_name && <p>Compartido por {deck.partner_name}</p>}
        {(deck.event_placing || deck.player_name) && (
          <p>{[deck.event_placing && formatPlacing(deck.event_placing), deck.player_name].filter(Boolean).join(' · ')}</p>
        )}
        {deck.event_name && <p>{deck.event_name}</p>}
        {deck.event_on && <p>Usado el {formatDeckDate(deck.event_on)}</p>}
        {!deck.event_name && deck.description && <p>{deck.description}</p>}
      </div>
    </Link>
  );
}
