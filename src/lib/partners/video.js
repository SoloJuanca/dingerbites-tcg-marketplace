// Videos are linked, not uploaded: the partner keeps the views on their own channel.

const ID = '([\\w-]+)';
const PROVIDERS = [
  {
    provider: 'YouTube',
    hosts: ['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'],
    paths: [new RegExp(`^/(?:shorts|live|embed)/${ID}`)],
    queryId: 'v',
    toEmbed: (id) => `https://www.youtube-nocookie.com/embed/${id}`
  },
  { provider: 'YouTube', hosts: ['youtu.be'], paths: [new RegExp(`^/${ID}`)], toEmbed: (id) => `https://www.youtube-nocookie.com/embed/${id}` },
  { provider: 'TikTok', hosts: ['tiktok.com', 'm.tiktok.com'], paths: [/^\/@[\w.-]+\/video\/(\d+)/], toEmbed: (id) => `https://www.tiktok.com/player/v1/${id}` },
  { provider: 'Instagram', hosts: ['instagram.com'], paths: [new RegExp(`^/(?:[\\w.]+/)?(?:reel|reels|p|tv)/${ID}`)], toEmbed: (id) => `https://www.instagram.com/reel/${id}/embed` }
];

/** Returns { provider, id, embedUrl, thumbnail, isVertical }, or null if the address is not a video we can show. */
export function parseVideo(value) {
  let url;
  try {
    url = new URL(String(value ?? '').trim());
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  const host = url.hostname.replace(/^www\./, '');
  const source = PROVIDERS.find(({ hosts }) => hosts.includes(host));
  if (!source) return null;

  const fromQuery = source.queryId && url.pathname === '/watch' ? url.searchParams.get(source.queryId) : null;
  const id = fromQuery || source.paths.map((path) => url.pathname.match(path)?.[1]).find(Boolean);
  if (!id || !/^[\w-]{5,40}$/.test(id)) return null;

  const isYouTube = source.provider === 'YouTube';
  return {
    provider: source.provider,
    id,
    embedUrl: source.toEmbed(id),
    thumbnail: isYouTube ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null,
    isVertical: !isYouTube || url.pathname.startsWith('/shorts/')
  };
}
