import Link from 'next/link';
import Header from '../../components/Header/Header';
import Footer from '../../components/Footer/Footer';
import PartnerAvatar from '../../components/PartnerAvatar/PartnerAvatar';
import PartnerPostCard from '../../components/PartnerPostCard/PartnerPostCard';
import { listActivePartners, listPublicPosts } from '../../lib/db/partners';
import { getGameBySlug } from '../../lib/games';
import styles from './partners.module.css';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Comunidad',
  description: 'Videos, blogs y decks de los partners de Dingerbites TCG.'
};

export default async function PartnersPage() {
  const [partners, posts] = await Promise.all([listActivePartners(), listPublicPosts({ limit: 24 })]);

  return (
    <>
      <Header />
      <main className={styles.page}>
        <div>
          <h1 className={styles.title}>Comunidad</h1>
          <p className={styles.intro}>Videos, blogs y decks de gente que vive los TCG. Conoce a nuestros partners.</p>
        </div>

        {partners.length === 0 && <p className={styles.empty}>Pronto verás aquí a nuestros primeros partners.</p>}
        {partners.length > 0 && (
          <ul className={styles.partners}>
            {partners.map((partner) => (
              <li key={partner.id}>
                <Link href={`/partners/${partner.slug}`} className={styles.partner}>
                  <PartnerAvatar name={partner.display_name} url={partner.avatar_url} size={64} />
                  <div>
                    <h2>{partner.display_name}</h2>
                    <p>{partner.games.map((slug) => getGameBySlug(slug)?.name).filter(Boolean).join(', ') || 'Partner'}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {posts.length > 0 && (
          <section>
            <h2 className={styles.subtitle}>Lo más reciente</h2>
            <ul className={styles.grid}>
              {posts.map((post) => <li key={post.id}><PartnerPostCard post={post} /></li>)}
            </ul>
          </section>
        )}
      </main>
      <Footer />
    </>
  );
}
