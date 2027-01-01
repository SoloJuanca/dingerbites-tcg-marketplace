import { permanentRedirect } from 'next/navigation';

// The store's product address. Here each card lives in /cards/[slug].
export default async function CatalogSlugPage({ params }) {
  const { slug } = await params;
  permanentRedirect(`/cards/${encodeURIComponent(slug)}`);
}
