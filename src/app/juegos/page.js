import Header from '../../components/Header/Header';
import Footer from '../../components/Footer/Footer';
import GameCards from '../../components/GameCards/GameCards';
import styles from './juegos.module.css';

export const metadata = {
  title: 'Juegos de cartas',
  description: 'Elige tu juego y compra cartas sueltas y producto sellado a vendedores en México.',
  alternates: { canonical: '/juegos' }
};

export default function GamesPage() {
  return (
    <>
      <Header />
      <main className={styles.main}>
        <div className="container">
          <h1 className={styles.pageTitle}>Elige tu juego</h1>
        </div>
        <GameCards />
      </main>
      <Footer />
    </>
  );
}
