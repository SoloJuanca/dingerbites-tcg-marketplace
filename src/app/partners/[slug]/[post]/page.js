import { cache } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Header from '../../../../components/Header/Header';
import Footer from '../../../../components/Footer/Footer';
import PartnerAvatar from '../../../../components/PartnerAvatar/PartnerAvatar';
import PostBody from '../../../../components/PostBody/PostBody';
import VideoPlayer from '../../../../components/VideoPlayer/VideoPlayer';
import { getPublicPost } from '../../../../lib/db/partners';
import { getGameBySlug, getGameHref } from '../../../../lib/games';
import { formatPostDate } from '../../../../lib/partners/dates';
import { getExcerpt } from '../../../../lib/partners/postText';
import { parseVideo } from '../../../../lib/partners/video';
import styles from '../../partners.module.css';

export const dynamic = 'force-dynamic';

const getPost = cache(getPublicPost);

export async function generateMetadata({ params }) {
  const { slug, post: postSlug } = await params;
  const post = await getPost(slug, postSlug);
  if (!post) return {};
  const title = `${post.title}, por ${post.partner_name}`;
  const description = getExcerpt(post.body) || `Video de ${post.partner_name}.`;
  const image = post.cover_url || parseVideo(post.video_url)?.thumbnail;
  return {
    title,
    description,
    openGraph: { title, description, type: 'article', publishedTime: post.published_at.toISOString(), ...(image && { images: [image] }) }
  };
}

export default async function PartnerPostPage({ params }) {
  const { slug, post: postSlug } = await params;
  const post = await getPost(slug, postSlug);
  if (!post) notFound();
  const game = getGameBySlug(post.game);

  return (
    <>
      <Header />
      <main className={styles.page}>
        <article className={styles.article}>
          <h1 className={styles.title}>{post.title}</h1>
          <Link href={`/partners/${post.partner_slug}`} className={styles.author}>
            <PartnerAvatar name={post.partner_name} url={post.partner_avatar} size={48} />
            <span>
              <strong>{post.partner_name}</strong>
              <time dateTime={post.published_at.toISOString()}>{formatPostDate(post.published_at)}</time>
            </span>
          </Link>
          {post.kind === 'video' && <VideoPlayer url={post.video_url} title={post.title} />}
          {post.kind === 'blog' && post.cover_url && <img src={post.cover_url} alt="" className={styles.articleCover} />}
          <PostBody text={post.body} />
          {game && <p><Link href={getGameHref(game)} className={styles.link}>Ver cartas y decks de {game.name}</Link></p>}
        </article>
      </main>
      <Footer />
    </>
  );
}
