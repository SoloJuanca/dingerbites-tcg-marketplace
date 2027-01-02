import Link from 'next/link';
import { CardIcon } from '../CardScene/CardScene';
import Icon from '../Icon/Icon';
import TopDeckCredit from '../TopDeckCredit/TopDeckCredit';
import styles from './DeckBand.module.css';

const CARDS = [
  { motif: 'ship', color: 'pink' },
  { motif: 'bolt', color: 'yellow' },
  { motif: 'sword', color: 'sky' },
  { motif: 'potion', color: 'mint' }
];

/** Invites to fill the cart from a deck. With a game, also says what its decks need. */
export default function DeckBand({ game = null, decks = [] }) {
  return (
    <section id="decks" className={styles.section}>
      <div className="container">
        <div className={styles.band}>
          <div className={styles.main}>
            <h2 className={styles.title}>
              {game ? `Arma tu deck de ${game.name}` : '¿Ya tienes tu deck?'}
            </h2>
            <p>Pega tu lista y buscamos quién vende cada carta. Tú decides qué se va al carrito.</p>
            <Link href={game ? `/decks?juego=${game.slug}` : '/decks'} className={styles.button}>
              Llenar mi carrito
            </Link>
          </div>

          {!game && (
            <div className={styles.cards}>
              {CARDS.map((card) => <CardIcon key={card.motif} {...card} />)}
            </div>
          )}
          {game && (
            <div className={styles.rules}>
              <dl className={styles.amounts}>
                {game.deck.map(({ amount, label }) => (
                  <div key={label} className={styles.amount}>
                    <dt>{amount}</dt>
                    <dd>{label}</dd>
                  </div>
                ))}
              </dl>
              <p className={styles.note}>{game.deckNote}</p>
            </div>
          )}
        </div>

        {decks.length > 0 && (
          <ul className={styles.decks}>
            {decks.map((deck) => (
              <li key={deck.slug}>
                <Link href={`/decks/${deck.slug}`} className={styles.deck}>
                  <span>
                    <strong>{deck.name}</strong>
                    {deck.description && <span className={styles.description}>{deck.description}</span>}
                  </span>
                  <Icon name="arrow_forward" size={24} />
                </Link>
              </li>
            ))}
          </ul>
        )}
        <TopDeckCredit decks={decks} />
      </div>
    </section>
  );
}
