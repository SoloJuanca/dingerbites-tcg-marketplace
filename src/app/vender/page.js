import Header from '../../components/Header/Header';
import Footer from '../../components/Footer/Footer';
import StartSelling from './StartSelling';
import styles from './vender.module.css';

export const metadata = {
  title: 'Vende tus cartas',
  description: 'Solicita tu tienda en el marketplace TCG de Dingerbites.'
};

const STEPS = [
  ['Cuéntanos qué vendes', 'Nombre de tu tienda, teléfono, RFC, dirección de origen y un enlace o fotos de tu inventario.'],
  ['Verifica tu identidad en Stripe', 'Stripe revisa tu identificación y tu cuenta bancaria. Dingerbites no guarda esos documentos.'],
  ['Espera nuestra revisión', 'Una persona del equipo revisa tu solicitud. Si falta algo, te decimos qué corregir.'],
  ['Publica tus cartas', 'Al inicio hay un tope de ofertas y de precio, que puede subir con tus ventas.']
];

export default function SellPage() {
  return (
    <>
      <Header />
      <main className={styles.page}>
        <h1 className={styles.title}>Vende tus cartas en Dingerbites</h1>
        <p className={styles.intro}>Revisamos a cada vendedor antes de que publique, para que comprar sea seguro.</p>
        <ol className={styles.steps}>
          {STEPS.map(([title, text]) => (
            <li key={title} className={styles.step}>
              <h2>{title}</h2>
              <p>{text}</p>
            </li>
          ))}
        </ol>
        <StartSelling />
      </main>
      <Footer />
    </>
  );
}
