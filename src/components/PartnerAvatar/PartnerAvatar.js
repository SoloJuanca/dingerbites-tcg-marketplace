import Image from 'next/image';
import styles from './PartnerAvatar.module.css';

/** The photo of a partner, or the first letter of the name. Decorative: the name is always next to it. */
export default function PartnerAvatar({ name, url, size = 40 }) {
  if (url) return <Image src={url} alt="" width={size} height={size} className={styles.avatar} style={{ width: size, height: size }} />;
  return (
    <span className={styles.initial} style={{ width: size, height: size, fontSize: size * 0.45 }} aria-hidden="true">
      {name.charAt(0).toUpperCase()}
    </span>
  );
}
