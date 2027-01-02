import { parsePostText } from '../../lib/partners/postText';
import styles from './PostBody.module.css';

const Inline = ({ parts }) => parts.map((part, i) => {
  if (part.type === 'bold') return <strong key={i}>{part.text}</strong>;
  if (part.type === 'link') return <a key={i} href={part.href} target="_blank" rel="noopener noreferrer nofollow">{part.text}</a>;
  return part.text;
});

/** Shows the text of a post with the formats of lib/partners/postText. */
export default function PostBody({ text }) {
  return (
    <div className={styles.body}>
      {parsePostText(text).map((block, i) => {
        if (block.type === 'heading') return <h2 key={i}><Inline parts={block.content} /></h2>;
        if (block.type === 'image') return <img key={i} src={block.src} alt={block.alt} loading="lazy" />;
        if (block.type === 'list') return <ul key={i}>{block.lines.map((line, j) => <li key={j}><Inline parts={line} /></li>)}</ul>;
        return <p key={i}>{block.lines.map((line, j) => <span key={j}>{j > 0 && <br />}<Inline parts={line} /></span>)}</p>;
      })}
    </div>
  );
}
