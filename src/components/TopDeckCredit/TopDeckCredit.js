import styles from './TopDeckCredit.module.css';

/** The credit TopDeck.gg asks for wherever its data is shown. Nothing when no deck comes from it. */
export default function TopDeckCredit({ decks }) {
  if (!decks.some((deck) => deck.source_url?.startsWith('https://topdeck.gg/'))) return null;
  return (
    <p className={styles.credit}>
      Datos de torneos de <a href="https://topdeck.gg" target="_blank" rel="noopener noreferrer">TopDeck.gg</a>
    </p>
  );
}
