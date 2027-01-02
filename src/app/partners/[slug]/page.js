import { cache } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Header from '../../../components/Header/Header';
import Footer from '../../../components/Footer/Footer';
import PartnerAvatar from '../../../components/PartnerAvatar/PartnerAvatar';
import PartnerPostCard from '../../../components/PartnerPostCard/PartnerPostCard';
import SocialLinks from '../../../components/SocialLinks/SocialLinks';
import { listPublishedDecks } from '../../../lib/db/decks';
import { getActivePartnerBySlug, listPublicPosts } from '../../../lib/db/partners';
import { getGameBySlug, getGameHref } from '../../../lib/games';
import styles from '../partners.module.css';

export const dynamic = 'force-dynamic';

const getPartner = cache(getActivePartnerBySlug);

export async function generateMetadata({ params }) {
  const partner = await getPartner((await params).slug);
  if (!partner) return {};
  const title = `${partner.display_name}, partner de la comunidad`;
  const description = partner.bio.slice(0, 160) || `Videos, blogs y decks de ${partner.display_name}.`;
  const image = partner.cover_url || partner.avatar_url;
  return { title, description, openGraph: { title, description, ...(image && { images: [image] }) } };
}

export default async function PartnerPage({ params }) {
  const partner = await getPartner((await params).slug);
  if (!partner) notFound();
  const [posts, decks] = await Promise.all([
    listPublicPosts({ partnerId: partner.id, limit: 200 }),
    listPublishedDecks(null, partner.id)
  ]);
  const sections = [
    { title: 'Videos', posts: posts.filter((post) => post.kind === 'video') },
    { title: 'Blog', posts: posts.filter((post) => post.kind === 'blog') }
  ].filter((section) => section.posts.length > 0);

  return (
    <>
      <Header />
      <main className={styles.page}>
        <section className={styles.profile}>
          <div className={styles.banner}>
            {partner.cover_url && <Image src={partner.cover_url} alt="" fill sizes="1200px" priority className={styles.bannerImage} />}
          </div>
          <div className={styles.identity}>
            <div className={styles.avatar}>
              <PartnerAvatar name={partner.display_name} url={partner.avatar_url} size={120} />
            </div>
            <h1 className={styles.title}>{partner.display_name}</h1>
            <p className={styles.badge}>Partner de Dingerbites</p>
            {partner.bio && <p className={styles.bio}>{partner.bio}</p>}
            {partner.games.length > 0 && (
              <p className={styles.games}>
                Juega{' '}
                {partner.games.map(getGameBySlug).filter(Boolean).map((game, i) => (
                  <span key={game.slug}>{i > 0 && ', '}<Link href={getGameHref(game)}>{game.name}</Link></span>
                ))}
              </p>
            )}
            <SocialLinks links={partner.links} />
          </div>
        </section>

        {sections.map((section) => (
          <section key={section.title}>
            <h2 className={styles.subtitle}>{section.title}</h2>
            <ul className={styles.grid}>
              {section.posts.map((post) => <li key={post.id}><PartnerPostCard post={post} showAuthor={false} /></li>)}
            </ul>
          </section>
        ))}

        {decks.length > 0 && (
          <section>
            <h2 className={styles.subtitle}>Decks</h2>
            <ul className={styles.grid}>
              {decks.map((deck) => (
                <li key={deck.slug}>
                  <Link href={`/decks/${deck.slug}`} className={styles.deck}>
                    <p>{getGameBySlug(deck.game)?.name}</p>
                    <h3>{deck.name}</h3>
                    {deck.description && <p>{deck.description}</p>}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {sections.length === 0 && decks.length === 0 && (
          <p className={styles.empty}>{partner.display_name} todavía no publica nada. Vuelve pronto.</p>
        )}
      </main>
      <Footer />
    </>
  );
}
