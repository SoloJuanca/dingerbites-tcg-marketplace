import { listCardSlugs } from '../lib/db/cards';
import { GAMES, getGameHref } from '../lib/games';

// Read from the database on request, not while building the site.
export const dynamic = 'force-dynamic';

const MAX_CARDS = 45000; // A sitemap file accepts up to 50,000 addresses.

export default async function sitemap() {
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';

  const paths = ['/', '/catalog', '/decks', '/partners', '/juegos', ...GAMES.map(getGameHref), '/reviews', '/contact', '/privacidad', '/terminos'];
  const pages = paths.map((path) => ({
    url: `${baseUrl}${path}`,
    changeFrequency: 'weekly',
    priority: path === '/' ? 1 : 0.7
  }));

  try {
    const cards = await listCardSlugs(MAX_CARDS);
    return pages.concat(
      cards.map((card) => ({
        url: `${baseUrl}/cards/${card.slug}`,
        lastModified: card.updated_at,
        changeFrequency: 'daily',
        priority: 0.6
      }))
    );
  } catch (error) {
    console.error('Sitemap without cards:', error);
    return pages;
  }
}
