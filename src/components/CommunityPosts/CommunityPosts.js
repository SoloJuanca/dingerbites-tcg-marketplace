import Link from 'next/link';
import PartnerPostCard from '../PartnerPostCard/PartnerPostCard';
import styles from './CommunityPosts.module.css';

/** The latest posts of the partners. Shows nothing until there is one. */
export default function CommunityPosts({ posts }) {
  if (posts.length === 0) return null;
  return (
    <section className={styles.section}>
      <div className="container">
        <header className={styles.header}>
          <h2 className={styles.title}>De la comunidad</h2>
          <Link href="/partners" className={styles.link}>Ver todo</Link>
        </header>
        <ul className={styles.grid}>
          {posts.map((post) => <li key={post.id}><PartnerPostCard post={post} /></li>)}
        </ul>
      </div>
    </section>
  );
}
