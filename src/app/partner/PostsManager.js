'use client';

import { useState } from 'react';
import { getGameBySlug } from '../../lib/games';
import { POST_KINDS } from '../../lib/partners/validatePartner';
import ContentList from './ContentList';
import PostForm from './PostForm';
import styles from './partner.module.css';

const EMPTY = { title: '', body: '', video_url: '', cover_url: null, game: '', is_published: true };

export default function PostsManager({ posts, partner, save }) {
  const [editing, setEditing] = useState(null);

  async function submit(post) {
    await save(post.id ? `/posts/${post.id}` : '/posts', post.id ? 'PUT' : 'POST', post);
    setEditing(null);
  }

  if (editing) return <PostForm key={editing.id || editing.kind} post={editing} onSave={submit} onCancel={() => setEditing(null)} />;
  return (
    <section className={styles.card}>
      <div className={styles.heading}>
        <h2>Videos y blog</h2>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={() => setEditing({ ...EMPTY, kind: 'video' })}>Compartir video</button>
          <button type="button" className={styles.primary} onClick={() => setEditing({ ...EMPTY, kind: 'blog' })}>Escribir blog</button>
        </div>
      </div>
      <ContentList
        items={posts.map((post) => ({
          ...post,
          detail: [POST_KINDS[post.kind], getGameBySlug(post.game)?.name].filter(Boolean).join(' · '),
          href: `/partners/${partner.slug}/${post.slug}`
        }))}
        emptyMessage="Todavía no publicas nada. Comparte tu primer video o escribe un blog."
        onEdit={(id) => setEditing(posts.find((post) => post.id === id))}
        onRemove={(id) => save(`/posts/${id}`, 'DELETE')}
      />
    </section>
  );
}
