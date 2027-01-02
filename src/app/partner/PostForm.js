'use client';

import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import PostBody from '../../components/PostBody/PostBody';
import { GAMES } from '../../lib/games';
import { MAX_BODY_LENGTH } from '../../lib/partners/validatePartner';
import { parseVideo } from '../../lib/partners/video';
import ImageField from './ImageField';
import { useImageUpload } from './useImageUpload';
import styles from './partner.module.css';

export default function PostForm({ post, onSave, onCancel }) {
  const [form, setForm] = useState({ ...post, game: post.game || '', video_url: post.video_url || '' });
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const textRef = useRef(null);
  const isVideo = post.kind === 'video';
  const set = (changes) => setForm((current) => ({ ...current, ...changes }));

  // The image goes in its own line, where the cursor was.
  const image = useImageUpload((url) => setForm((current) => {
    const at = textRef.current?.selectionStart ?? current.body.length;
    return { ...current, body: `${current.body.slice(0, at).trimEnd()}\n\n![](${url})\n\n${current.body.slice(at).trimStart()}`.trimStart() };
  }));

  async function submit(event) {
    event.preventDefault();
    setIsSaving(true);
    setError('');
    try {
      await onSave(form);
      toast.success(form.is_published ? 'Publicado' : 'Borrador guardado');
    } catch (saveError) {
      setError(saveError.message || 'No se pudo guardar');
      setIsSaving(false);
    }
  }

  return (
    <form className={styles.card} onSubmit={submit}>
      <h2>{isVideo ? 'Video' : 'Blog'}</h2>
      {isVideo && (
        <label className={styles.field}>
          Enlace del video
          <input type="url" value={form.video_url} onChange={(event) => set({ video_url: event.target.value })} placeholder="https://www.youtube.com/watch?v=..." maxLength={500} required />
          <span className={styles.hint}>
            {form.video_url && !parseVideo(form.video_url)
              ? 'No reconocemos este enlace. Ábrelo en el navegador y copia la dirección completa.'
              : 'De YouTube, TikTok o Instagram'}
          </span>
        </label>
      )}
      <label className={styles.field}>
        Título
        <input value={form.title} onChange={(event) => set({ title: event.target.value })} maxLength={140} required />
      </label>
      <label className={styles.field}>
        Juego
        <select value={form.game} onChange={(event) => set({ game: event.target.value })}>
          <option value="">Ninguno en especial</option>
          {GAMES.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
        </select>
      </label>
      <ImageField
        label="Portada (opcional)"
        hint={isVideo ? 'En YouTube usamos la del video si no subes otra' : 'Horizontal, hasta 4 MB'}
        value={form.cover_url}
        onChange={(cover_url) => set({ cover_url })}
      />
      <label className={styles.field}>
        {isVideo ? 'Descripción (opcional)' : 'Texto'}
        <textarea ref={textRef} rows={isVideo ? 5 : 16} value={form.body} onChange={(event) => set({ body: event.target.value })} maxLength={MAX_BODY_LENGTH} required={!isVideo} />
        <span className={styles.hint}>Formato: ## subtítulo, **negritas**, - lista, [texto](https://enlace)</span>
      </label>
      <label className={styles.field}>
        Agregar imagen al texto
        <input type="file" accept={image.accept} onChange={image.upload} disabled={image.isUploading} />
        {image.isUploading && <span className={styles.hint}>Subiendo...</span>}
        {image.error && <span role="alert" className={styles.error}>{image.error}</span>}
      </label>
      {form.body.trim() && (
        <details className={styles.details}>
          <summary>Vista previa del texto</summary>
          <PostBody text={form.body} />
        </details>
      )}
      <label className={styles.check}>
        <input type="checkbox" checked={form.is_published} onChange={(event) => set({ is_published: event.target.checked })} />
        Publicar (si no, se guarda como borrador)
      </label>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={isSaving || image.isUploading}>{isSaving ? 'Guardando...' : 'Guardar'}</button>
        <button type="button" className={styles.button} onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}
