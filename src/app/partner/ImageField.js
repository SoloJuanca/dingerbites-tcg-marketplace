'use client';

import { useImageUpload } from './useImageUpload';
import styles from './partner.module.css';

export default function ImageField({ label, hint, value, onChange }) {
  const { upload, isUploading, error, accept } = useImageUpload(onChange);
  return (
    <div className={styles.imageField}>
      <label className={styles.field}>
        {label}
        <input type="file" accept={accept} onChange={upload} disabled={isUploading} />
      </label>
      <p className={styles.hint}>{isUploading ? 'Subiendo...' : hint}</p>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {value && (
        <div className={styles.preview}>
          <img src={value} alt="Imagen actual" />
          <button type="button" className={styles.button} onClick={() => onChange(null)}>Quitar</button>
        </div>
      )}
    </div>
  );
}
