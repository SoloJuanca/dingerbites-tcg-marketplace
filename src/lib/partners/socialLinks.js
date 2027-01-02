/** Networks a partner can share, in the order they are shown. toUrl turns "@name" into an address. */
export const SOCIAL_NETWORKS = [
  { key: 'instagram', label: 'Instagram', hosts: ['instagram.com'], toUrl: (name) => `https://www.instagram.com/${name}` },
  { key: 'tiktok', label: 'TikTok', hosts: ['tiktok.com'], toUrl: (name) => `https://www.tiktok.com/@${name}` },
  { key: 'youtube', label: 'YouTube', hosts: ['youtube.com', 'youtu.be'], toUrl: (name) => `https://www.youtube.com/@${name}` },
  { key: 'twitch', label: 'Twitch', hosts: ['twitch.tv'], toUrl: (name) => `https://www.twitch.tv/${name}` },
  { key: 'x', label: 'X', hosts: ['x.com', 'twitter.com'], toUrl: (name) => `https://x.com/${name}` },
  { key: 'facebook', label: 'Facebook', hosts: ['facebook.com', 'fb.com', 'fb.me'] },
  { key: 'discord', label: 'Discord', hosts: ['discord.gg', 'discord.com'] },
  { key: 'website', label: 'Sitio web', hosts: null }
];

/** Returns the full address, or null if it does not belong to that network. */
export function toSocialUrl({ hosts, toUrl }, value) {
  const text = value.trim();
  if (toUrl && /^@?[\w.-]{2,60}$/.test(text) && (text.startsWith('@') || !text.includes('.'))) {
    return toUrl(text.replace(/^@/, ''));
  }
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.username || !url.hostname.includes('.') || url.href.length > 300) return null;
  const isOfNetwork = !hosts || hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  return isOfNetwork ? url.href : null;
}
