// Rules of the partner's profile and posts. No database or network here, so they are easy to test.
import { getGameBySlug } from '../games';
import { ValidationError } from '../vendorApplication';
import { SOCIAL_NETWORKS, toSocialUrl } from './socialLinks';
import { parseVideo } from './video';

export const MAX_BODY_LENGTH = 30000;
export const MAX_BIO_LENGTH = 600;
export const POST_KINDS = { blog: 'Blog', video: 'Video' };

function text(value, label, max, { isRequired = false } = {}) {
  const clean = typeof value === 'string' ? value.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim() : '';
  if (isRequired && !clean) throw new ValidationError(`${label} es obligatorio`);
  if (clean.length > max) throw new ValidationError(`${label}: máximo ${max} caracteres`);
  return clean;
}

export const normalizePartnerName = (value) =>
  text(value, 'El nombre público', 60, { isRequired: true }).replace(/\s+/g, ' ');

/** Only images this partner uploaded, or the one that was already there. */
function image(value, partnerId, current) {
  if (!value) return null;
  if (value === current) return value;
  const isOwn = typeof value === 'string'
    && new RegExp(`^https://storage\\.googleapis\\.com/[\\w.-]+/partners/${partnerId}/[\\w.-]+$`).test(value);
  if (!isOwn) throw new ValidationError('Sube la imagen desde tu panel');
  return value;
}

export function normalizeProfile(body, partner) {
  const links = {};
  for (const network of SOCIAL_NETWORKS) {
    const value = body?.links?.[network.key];
    if (typeof value !== 'string' || !value.trim()) continue;
    const url = toSocialUrl(network, value);
    if (!url) throw new ValidationError(`${network.label}: revisa el enlace`);
    links[network.key] = url;
  }
  const games = Array.isArray(body?.games) ? [...new Set(body.games)] : [];
  if (!games.every((slug) => getGameBySlug(slug))) throw new ValidationError('Elige juegos de la lista');
  return {
    display_name: normalizePartnerName(body?.display_name),
    bio: text(body?.bio, 'Tu presentación', MAX_BIO_LENGTH),
    avatar_url: image(body?.avatar_url, partner.id, partner.avatar_url),
    cover_url: image(body?.cover_url, partner.id, partner.cover_url),
    games,
    links
  };
}

export function normalizePost(body, partner, current = null) {
  const kind = current?.kind || body?.kind;
  if (!Object.hasOwn(POST_KINDS, kind)) throw new ValidationError('Elige si es un video o un blog');
  const isVideo = kind === 'video';
  const post = {
    kind,
    title: text(body?.title, 'El título', 140, { isRequired: true }).replace(/\s+/g, ' '),
    body: text(body?.body, 'El texto', MAX_BODY_LENGTH, { isRequired: !isVideo }),
    cover_url: image(body?.cover_url, partner.id, current?.cover_url),
    video_url: isVideo ? text(body?.video_url, 'El enlace del video', 500, { isRequired: true }) : null,
    game: body?.game || null,
    is_published: body?.is_published === true
  };
  if (post.game && !getGameBySlug(post.game)) throw new ValidationError('Elige un juego de la lista');
  if (isVideo && !parseVideo(post.video_url)) {
    throw new ValidationError('Pega el enlace completo de un video de YouTube, TikTok o Instagram');
  }
  return post;
}
