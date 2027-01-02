import { parseVideo } from '../../lib/partners/video';
import styles from './VideoPlayer.module.css';

/** The network's own player. Shows nothing if the address is not a video we know. */
export default function VideoPlayer({ url, title }) {
  const video = parseVideo(url);
  if (!video) return null;
  return (
    <div className={styles.wrapper}>
      <iframe
        className={video.isVertical ? styles.vertical : styles.wide}
        src={video.embedUrl}
        title={title}
        loading="lazy"
        allow="accelerometer; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
      <a href={url} target="_blank" rel="noopener noreferrer nofollow">Ver en {video.provider}</a>
    </div>
  );
}
