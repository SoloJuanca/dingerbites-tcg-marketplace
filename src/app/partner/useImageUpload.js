'use client';

import { useState } from 'react';
import { useAuth } from '../../lib/AuthContext';

const MAX_MB = 4;

/** Uploads the file chosen in an input and gives its address to onUploaded. */
export function useImageUpload(onUploaded) {
  const { apiRequest } = useAuth();
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState('');

  async function upload(event) {
    const [file] = event.target.files;
    event.target.value = ''; // the same file can be chosen again
    if (!file) return;
    if (file.size > MAX_MB * 1024 * 1024) {
      setError(`La imagen debe pesar menos de ${MAX_MB} MB`);
      return;
    }
    setError('');
    setIsUploading(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const response = await apiRequest('/api/partner/images', { method: 'POST', body });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      onUploaded(data.url);
    } catch (uploadError) {
      setError(uploadError.message || 'No se pudo subir la imagen');
    } finally {
      setIsUploading(false);
    }
  }

  return { upload, isUploading, error, accept: 'image/jpeg,image/png,image/webp' };
}
