import CardScene from '../CardScene/CardScene';
import styles from './Hero.module.css';

/** First panel of the home page and of each game, with the store's illustration. */
export default function Hero({ title, text, scene, background, children }) {
  return (
    <section className={styles.section}>
      <div className="container">
        <div className={styles.panel} style={background && { '--hero-from': background.from, '--hero-to': background.to }}>
          <div className={styles.text}>
            <h1 className={styles.title}>{title}</h1>
            <p className={styles.subtitle}>{text}</p>
            {children}
          </div>
          <CardScene {...scene} className={styles.scene} />
        </div>
      </div>
    </section>
  );
}
