// The small set of formats a post accepts: "## " titles, "- " lists, **bold**, [text](link) and
// ![description](image). It returns plain data and never HTML, so a post cannot run code.

const INLINE = /\*\*(.+?)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>]*[^\s<>.,;:!?)\]])/g;
const IMAGE = /^!\[([^\]]*)\]\((https:\/\/storage\.googleapis\.com\/[\w.-]+\/partners\/[\w./-]+)\)$/;

function parseInline(text) {
  const parts = [];
  let end = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > end) parts.push({ type: 'text', text: text.slice(end, match.index) });
    const [whole, bold, label, href, bareUrl] = match;
    if (bold) parts.push({ type: 'bold', text: bold });
    else parts.push({ type: 'link', text: label || bareUrl, href: href || bareUrl });
    end = match.index + whole.length;
  }
  if (end < text.length) parts.push({ type: 'text', text: text.slice(end) });
  return parts;
}

function getLineType(line) {
  if (/^#{1,3}\s+\S/.test(line)) return 'heading';
  if (/^[-*]\s+\S/.test(line)) return 'list';
  if (IMAGE.test(line)) return 'image';
  return 'paragraph';
}

/** @returns {{ type: 'heading'|'list'|'image'|'paragraph' }[]} blocks for PostBody */
export function parsePostText(body) {
  const blocks = [];
  let open = null; // the list or paragraph that the next line may continue
  for (const line of body.split('\n').map((row) => row.trim())) {
    if (!line) {
      open = null;
      continue;
    }
    const type = getLineType(line);
    if (type === 'heading') blocks.push({ type, content: parseInline(line.replace(/^#+\s+/, '')) });
    if (type === 'image') {
      const [, alt, src] = line.match(IMAGE);
      blocks.push({ type, alt, src });
    }
    if (type === 'heading' || type === 'image') {
      open = null;
      continue;
    }
    if (open?.type !== type) {
      open = { type, lines: [] };
      blocks.push(open);
    }
    open.lines.push(parseInline(type === 'list' ? line.replace(/^[-*]\s+/, '') : line));
  }
  return blocks;
}

/** First words of a post without its formats, for cards and search engines. */
export function getExcerpt(body, max = 160) {
  const plain = parsePostText(body)
    .filter((block) => block.type !== 'image')
    .flatMap((block) => (block.content ? [block.content] : block.lines))
    .map((line) => line.map((part) => part.text).join(''))
    .join(' ');
  return plain.length <= max ? plain : `${plain.slice(0, max).replace(/\s+\S*$/, '')}…`;
}
