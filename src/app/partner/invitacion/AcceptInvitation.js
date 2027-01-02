'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '../../../lib/AuthContext';
import styles from '../../auth/register/register.module.css';

const FIELDS = [
  { name: 'firstName', label: 'Nombre', autoComplete: 'given-name', maxLength: 60 },
  { name: 'lastName', label: 'Apellido', autoComplete: 'family-name', maxLength: 60 },
  { name: 'password', label: 'Contraseña', type: 'password', autoComplete: 'new-password', minLength: 8, placeholder: 'Al menos 8 caracteres' }
];

export default function AcceptInvitation() {
  const router = useRouter();
  const token = useSearchParams().get('token') || '';
  const { user, isAuthenticated, isLoading, apiRequest, login, logout, updateUser } = useAuth();
  const [invitation, setInvitation] = useState(null);
  const [form, setForm] = useState({ firstName: '', lastName: '', password: '', termsAccepted: false });
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    fetch(`/api/partner/invitation?${new URLSearchParams({ token })}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (isCurrent) setInvitation(data.invitation);
      })
      .catch((loadError) => isCurrent && setError(loadError.message || 'No se pudo abrir la invitación'));
    return () => { isCurrent = false; };
  }, [token]);

  async function accept(event) {
    event.preventDefault();
    setIsSaving(true);
    setError('');
    try {
      const response = await apiRequest('/api/partner/invitation', {
        method: 'POST',
        body: JSON.stringify(isAuthenticated ? { token } : { token, ...form })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (isAuthenticated) {
        updateUser({ is_partner: true });
      } else {
        const session = await login(invitation.email, form.password);
        if (!session.success) {
          router.push('/auth/login?redirect=/partner');
          return;
        }
      }
      router.push('/partner');
    } catch (acceptError) {
      setError(acceptError.message || 'No se pudo aceptar la invitación');
      setIsSaving(false);
    }
  }

  const loginHref = `/auth/login?redirect=${encodeURIComponent(`/partner/invitacion?token=${token}`)}`;
  const isOtherAccount = isAuthenticated && invitation && user.email !== invitation.email;

  return (
    <main className={styles.container}>
      <div className={styles.registerBox}>
        <div className={styles.header}>
          <h1 className={styles.title}>{invitation ? `Hola, ${invitation.display_name}` : 'Invitación de partner'}</h1>
          {invitation && (
            <p className={styles.subtitle}>
              Te invitamos a ser partner de Dingerbites: tendrás tu propia página para tus videos, blogs, decks y redes sociales.
              La invitación es para {invitation.email}.
            </p>
          )}
          {!invitation && !error && <p className={styles.subtitle}>Abriendo tu invitación...</p>}
        </div>

        {error && <p role="alert" className={styles.submitError}>{error}</p>}

        {invitation && (!isLoading || isSaving) && isOtherAccount && (
          <div className={styles.form}>
            <p className={styles.checkboxText}>
              Ahora estás en la cuenta {user.email}. Cierra sesión para aceptar con {invitation.email}.
            </p>
            <button type="button" className={styles.submitBtn} onClick={logout}>Cerrar sesión</button>
          </div>
        )}

        {invitation && !isLoading && !isAuthenticated && invitation.has_account && (
          <div className={styles.form}>
            <p className={styles.checkboxText}>Ya tienes una cuenta con este correo. Inicia sesión y volverás aquí para aceptar.</p>
            <Link href={loginHref} className={styles.submitBtn} style={{ textAlign: 'center' }}>Iniciar sesión</Link>
          </div>
        )}

        {invitation && !isOtherAccount && (isAuthenticated || !invitation.has_account) && (!isLoading || isSaving) && (
          <form onSubmit={accept} className={styles.form}>
            {!isAuthenticated && (
              <>
                {FIELDS.map(({ name, label, type = 'text', ...input }) => (
                  <div key={name} className={styles.formGroup}>
                    <label htmlFor={name} className={styles.label}>{label}</label>
                    <input
                      id={name}
                      type={type}
                      className={styles.input}
                      value={form[name]}
                      onChange={(event) => setForm({ ...form, [name]: event.target.value })}
                      required
                      {...input}
                    />
                  </div>
                ))}
                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    className={styles.checkbox}
                    checked={form.termsAccepted}
                    onChange={(event) => setForm({ ...form, termsAccepted: event.target.checked })}
                    required
                  />
                  <span className={styles.checkboxText}>
                    Acepto los <Link href="/terminos" target="_blank" className={styles.legalLink}>Términos y Condiciones</Link>{' '}
                    y el <Link href="/privacidad" target="_blank" className={styles.legalLink}>Aviso de Privacidad</Link>.
                  </span>
                </label>
              </>
            )}
            <button type="submit" className={styles.submitBtn} disabled={isSaving}>
              {isSaving ? 'Aceptando...' : isAuthenticated ? 'Aceptar invitación' : 'Crear mi cuenta y aceptar'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
