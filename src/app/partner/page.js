'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Header from '../../components/Header/Header';
import Footer from '../../components/Footer/Footer';
import { useAuth } from '../../lib/AuthContext';
import DecksManager from './DecksManager';
import PostsManager from './PostsManager';
import ProfileForm from './ProfileForm';
import styles from './partner.module.css';

const TABS = { posts: 'Videos y blog', decks: 'Decks', profile: 'Mi página' };

export default function PartnerPanelPage() {
  const router = useRouter();
  const { apiRequest, isAuthenticated, isLoading } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('posts');

  const load = useCallback(async () => {
    try {
      const response = await apiRequest('/api/partner');
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setData(body);
    } catch (loadError) {
      setError(loadError.message || 'No se pudo cargar tu panel');
    }
  }, [apiRequest]);

  useEffect(() => {
    if (isLoading) return;
    if (isAuthenticated) load();
    else router.replace('/auth/login?redirect=/partner');
  }, [isLoading, isAuthenticated]);

  /** Sends a change, reloads the panel and returns what the server answered. Throws the message to show. */
  const save = useCallback(async (path, method, body) => {
    const response = await apiRequest(`/api/partner${path}`, { method, ...(body && { body: JSON.stringify(body) }) });
    const answer = await response.json();
    if (!response.ok) throw new Error(answer.error);
    await load();
    return answer;
  }, [apiRequest, load]);

  return (
    <>
      <Header />
      <main className={styles.page}>
        <div className={styles.heading}>
          <h1>Panel de partner</h1>
          {data && <Link href={`/partners/${data.partner.slug}`} className={styles.link}>Ver mi página</Link>}
        </div>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {!data && !error && <p>Cargando tu panel...</p>}
        {data && (
          <>
            <div className={styles.tabs}>
              {Object.entries(TABS).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={tab === key} className={tab === key ? styles.tabActive : styles.tab} onClick={() => setTab(key)}>
                  {label}
                </button>
              ))}
            </div>
            {tab === 'posts' && <PostsManager posts={data.posts} partner={data.partner} save={save} />}
            {tab === 'decks' && <DecksManager decks={data.decks} save={save} />}
            {tab === 'profile' && <ProfileForm partner={data.partner} save={save} />}
          </>
        )}
      </main>
      <Footer />
    </>
  );
}
