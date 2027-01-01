import Header from '../../components/Header/Header';
import VerifyEmail from './VerifyEmail';

export const metadata = {
  title: 'Confirmar correo',
  robots: { index: false, follow: false },
  referrer: 'no-referrer'
};

export default async function VerifyEmailPage({ searchParams }) {
  const { token } = await searchParams;
  return (
    <>
      <Header />
      <VerifyEmail token={typeof token === 'string' ? token : ''} />
    </>
  );
}
