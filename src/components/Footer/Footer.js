import Image from 'next/image';
import Link from 'next/link';
import Icon from '../Icon/Icon';
import { GAMES, getGameHref } from '../../lib/games';
import styles from './Footer.module.css';

export default function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.topSection}>
        <div className={styles.container}>
          <div className={styles.content}>
            <div className={styles.leftSection}>
              <div className={styles.foodSection}>
                <h3 className={styles.sectionTitle}>
                  <Icon name="sports_esports" size={32} className={styles.sectionIcon} />
                  Encuentra tus coleccionables favoritos!
                </h3>
              </div>
            </div>
            <div className={styles.rightSection}>
                <Link href="/catalog" className={styles.catalogButton}>
                <div className={styles.promoText}>
                  <span className={styles.highlight}>Explora el catálogo de cartas</span>
                </div>
                </Link>
            </div>
          </div>
        </div>
      </div>
      
      <div className={styles.bottomSection}>
        <div className={styles.container}>
          <div className={styles.footerContent}>
            <div className={styles.logo}>
              <Image
                src="/logo-wildshot.png"
                alt="Dingerbites"
                width={64}
                height={64}
                className={styles.footerLogoImage}
              />
            </div>
            <div className={styles.links}>
              <div className={styles.linkGroup}>
                <h4 className={styles.linkTitle}>Juegos</h4>
                {GAMES.map((game) => (
                  <Link key={game.slug} href={getGameHref(game)}>
                    <span className={styles.link}>{game.name}</span>
                  </Link>
                ))}
              </div>
              <div className={styles.linkGroup}>
                <h4 className={styles.linkTitle}>Empresa</h4>
                <Link href="/partners">
                  <span className={styles.link}>Comunidad</span>
                </Link>
                <Link href="/#reviews">
                <span className={styles.link}>
                  Reseñas
                  </span>
                </Link>
                <Link href="/contact">
                <span className={styles.link}>
                  Contacto
                  </span>
                </Link>
              </div>
              <div className={styles.linkGroup}>
                <h4 className={styles.linkTitle}>Legal</h4>
                <Link href="/terminos">
                <span className={styles.link}>
                  Términos y Condiciones
                  </span>
                </Link>
                <Link href="/privacidad">
                <span className={styles.link}>
                  Aviso de Privacidad
                  </span>
                </Link>
              </div>
            </div>
          </div>
          <div className={styles.copyright}>
            <p>Hecho por Moriet</p>
          </div>
        </div>
      </div>
    </footer>
  );
} 