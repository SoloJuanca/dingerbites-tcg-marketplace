'use client';

import Link from 'next/link';
import toast from 'react-hot-toast';
import styles from './partner.module.css';

/** What the partner has, with its status. Each item: { id, title, detail, href, is_published, hidden_at }. */
export default function ContentList({ items, emptyMessage, onEdit, onRemove }) {
  async function remove(item) {
    if (!window.confirm(`¿Borrar "${item.title}"? No se puede deshacer.`)) return;
    try {
      await onRemove(item.id);
    } catch (error) {
      toast.error(error.message || 'No se pudo borrar');
    }
  }

  if (items.length === 0) return <p>{emptyMessage}</p>;
  return items.map((item) => (
    <div key={item.id} className={styles.row}>
      <div>
        <strong>{item.is_published && !item.hidden_at ? <Link href={item.href} className={styles.link}>{item.title}</Link> : item.title}</strong>
        <p className={styles.hint}>
          {item.detail} · {item.hidden_at ? 'Oculto por Dingerbites' : item.is_published ? 'Publicado' : 'Borrador'}
        </p>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.button} onClick={() => onEdit(item.id)}>Editar</button>
        <button type="button" className={styles.button} onClick={() => remove(item)}>Borrar</button>
      </div>
    </div>
  ));
}
