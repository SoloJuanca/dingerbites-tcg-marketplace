import Image from 'next/image';
import Link from 'next/link';
import { getGameBySlug } from '../../lib/games';
import { formatPostDate } from '../../lib/partners/dates';
import { getExcerpt } from '../../lib/partners/postText';
import { POST_KINDS } from '../../lib/partners/validatePartner';
import { parseVideo } from '../../lib/partners/video';
import { CardIcon } from '../CardScene/CardScene';
import Icon from '../Icon/Icon';
import PartnerAvatar from '../PartnerAvatar/PartnerAvatar';
import styles from './PartnerPostCard.module.css';

const NO_GAME = { background: { from: '#ddd6fe', to: '#f8d9e8' }, scene: { cards: [{ motif: 'star', color: 'yellow' }] } };

export default function PartnerPostCard({ post, showAuthor = true }) {
  const game = getGameBySlug(post.game);
  const isVideo = post.kind === 'video';
  const cover = post.cover_url || parseVideo(post.video_url)?.thumbnail;
  const { background, scene } = game || NO_GAME;
  const excerpt = getExcerpt(post.body, 110);

  return (
    <Link href={`/partners/${post.partner_slug}/${post.slug}`} className={styles.card}>
      <div className={styles.cover} style={{ background: `linear-gradient(120deg, ${background.from}, ${background.to})` }}>
        {cover
          ? <Image src={cover} alt="" fill sizes="(max-width: 640px) 100vw, 360px" className={styles.image} />
          : <CardIcon {...scene.cards[0]} className={styles.drawing} />}
        {isVideo && <span className={styles.play}><Icon name="play_arrow" size={32} filled /></span>}
      </div>
      <div className={styles.text}>
        <p className={styles.meta}>{POST_KINDS[post.kind]}{game && ` · ${game.name}`} · {formatPostDate(post.published_at)}</p>
        <h3 className={styles.title}>{post.title}</h3>
        {excerpt && <p className={styles.excerpt}>{excerpt}</p>}
        {showAuthor && (
          <p className={styles.author}>
            <PartnerAvatar name={post.partner_name} url={post.partner_avatar} size={24} />
            {post.partner_name}
          </p>
        )}
      </div>
    </Link>
  );
}
