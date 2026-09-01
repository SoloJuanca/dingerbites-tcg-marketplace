import Header from '../../components/Header/Header';
import Footer from '../../components/Footer/Footer';
import MarketplaceCheckout from '../../components/MarketplaceCheckout/MarketplaceCheckout';

export const dynamic = 'force-dynamic';

export default function CheckoutPage() {
  return (
    <>
      <Header />
      <MarketplaceCheckout />
      <Footer />
    </>
  );
}
