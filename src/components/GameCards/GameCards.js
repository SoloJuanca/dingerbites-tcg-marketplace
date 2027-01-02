import Link from 'next/link';
import { GAMES, getGameHref } from '../../lib/games';
import styles from './GameCards.module.css';

export default function GameCards({ title, exclude = '' }) {
  return (
    <section className={styles.section}>
      <div className="container">
        {title && <h2 className={styles.title}>{title}</h2>}
        <ul className={styles.grid}>
          {GAMES.filter((game) => game.slug !== exclude).map((game) => (
            <li key={game.slug}>
              <Link
                href={getGameHref(game)}
                className={styles.card}
                style={{ '--game-from': game.colors.from, '--game-to': game.colors.to }}
              >
                <span className={styles.name}>{game.name}</span>
                <span className={styles.tagline}>{game.tagline}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
