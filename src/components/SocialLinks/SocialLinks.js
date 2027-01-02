import { SOCIAL_NETWORKS } from '../../lib/partners/socialLinks';
import { SOCIAL_ICONS } from './socialIcons';
import styles from './SocialLinks.module.css';

export default function SocialLinks({ links }) {
  const networks = SOCIAL_NETWORKS.filter(({ key }) => links[key]);
  if (networks.length === 0) return null;
  return (
    <ul className={styles.links}>
      {networks.map(({ key, label }) => (
        <li key={key}>
          <a href={links[key]} target="_blank" rel="noopener noreferrer nofollow" className={styles.link}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d={SOCIAL_ICONS[key]} /></svg>
            {label}
          </a>
        </li>
      ))}
    </ul>
  );
}
