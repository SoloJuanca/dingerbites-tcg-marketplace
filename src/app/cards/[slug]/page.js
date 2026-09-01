import Header from '../../../components/Header/Header';
import Footer from '../../../components/Footer/Footer';
import CardProductPage from '../../../components/CardProductPage/CardProductPage';
import { getCardWithOffers } from '../../../lib/db/cards';

export const dynamic = 'force-dynamic';

export default async function CardPage({ params }) {
  const { slug } = await params;
  const card = await getCardWithOffers(slug);

  if (!card) {
    return (
      <>
        <Header />
        <main style={{ padding: '64px 24px', textAlign: 'center' }}>
          <h1>Carta no encontrada</h1>
        </main>
        <Footer />
      </>
    );
  }

  return (
    <>
      <Header />
      <CardProductPage card={card} />
      <Footer />
    </>
  );
}
