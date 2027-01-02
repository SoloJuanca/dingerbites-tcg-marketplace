import Link from 'next/link';
import { GAMES, getGameHref } from '../../lib/games';
import { CardIcon } from '../CardScene/CardScene';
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
                style={{ '--game-from': game.background.from, '--game-to': game.background.to }}
              >
                <span className={styles.name}>{game.name}</span>
                <CardIcon {...game.scene.cards.at(-1)} className={styles.icon} />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
