'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { GAMES } from '../../lib/games';
import { SOCIAL_NETWORKS } from '../../lib/partners/socialLinks';
import { MAX_BIO_LENGTH } from '../../lib/partners/validatePartner';
import ImageField from './ImageField';
import styles from './partner.module.css';

export default function ProfileForm({ partner, save }) {
  const [form, setForm] = useState(partner);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const set = (changes) => setForm((current) => ({ ...current, ...changes }));

  async function submit(event) {
    event.preventDefault();
    setIsSaving(true);
    setError('');
    try {
      const answer = await save('', 'PUT', form);
      setForm(answer.partner);
      toast.success('Tu página quedó guardada');
    } catch (saveError) {
      setError(saveError.message || 'No se pudo guardar tu perfil');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form className={styles.card} onSubmit={submit}>
      <h2>Mi página</h2>
      <label className={styles.field}>
        Nombre público
        <input value={form.display_name} onChange={(event) => set({ display_name: event.target.value })} maxLength={60} required />
      </label>
      <label className={styles.field}>
        Presentación
        <textarea rows={4} value={form.bio} onChange={(event) => set({ bio: event.target.value })} maxLength={MAX_BIO_LENGTH} />
      </label>
      <div className={styles.columns}>
        <ImageField label="Foto" hint="Cuadrada, hasta 4 MB" value={form.avatar_url} onChange={(avatar_url) => set({ avatar_url })} />
        <ImageField label="Portada" hint="Horizontal, de unos 1200 x 240" value={form.cover_url} onChange={(cover_url) => set({ cover_url })} />
      </div>
      <fieldset className={styles.fieldset}>
        <legend>Juegos</legend>
        {GAMES.map(({ slug, name }) => (
          <label key={slug} className={styles.check}>
            <input
              type="checkbox"
              checked={form.games.includes(slug)}
              onChange={(event) => set({ games: event.target.checked ? [...form.games, slug] : form.games.filter((game) => game !== slug) })}
            />
            {name}
          </label>
        ))}
      </fieldset>
      <h3>Redes sociales</h3>
      <div className={styles.columns}>
        {SOCIAL_NETWORKS.map(({ key, label, toUrl }) => (
          <label key={key} className={styles.field}>
            {label}
            <input
              value={form.links[key] || ''}
              onChange={(event) => set({ links: { ...form.links, [key]: event.target.value } })}
              placeholder={toUrl ? '@usuario o enlace' : 'https://'}
              maxLength={300}
              autoCapitalize="none"
            />
          </label>
        ))}
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={isSaving}>{isSaving ? 'Guardando...' : 'Guardar'}</button>
      </div>
    </form>
  );
}
