import { NextResponse, after } from 'next/server';
import { authenticateVendor } from '../../../../lib/auth';
import { getVendorByUserId, canVendorPublish } from '../../../../lib/db/vendors';
import { getListableCard } from '../../../../lib/db/catalog';
import { publishOffer } from '../../../../lib/db/offers';
import { getAvailableStock } from '../../../../lib/db/savedCards';
import { notifyIfRestocked } from '../../../../lib/stockAlerts';
import { CONDITIONS, LANGUAGES } from '../../../../lib/offerLabels';

const PUBLISH_ERRORS = {
  NOT_ALLOWED: () => 'Tu tienda no puede publicar en este momento',
  PRICE_LIMIT: (limit) => `Por ahora puedes publicar cartas de hasta $${limit} MXN`,
  OFFER_LIMIT: (limit) => `Por ahora puedes tener hasta ${limit} ofertas activas`
};

export async function GET(request) {
  const user = await authenticateVendor(request);
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const vendor = await getVendorByUserId(user.id);
  if (!vendor) return NextResponse.json({ error: 'Vendedor no encontrado' }, { status: 404 });

  const { searchParams } = new URL(request.url);
  const limit = Number(searchParams.get('limit') || 100);
  const offset = Number(searchParams.get('offset') || 0);

  const { getOffersByVendor } = await import('../../../../lib/db/offers');
  const offers = await getOffersByVendor(vendor.id, { limit, offset });
  return NextResponse.json({ offers });
}

export async function POST(request) {
  const user = await authenticateVendor(request);
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const vendor = await getVendorByUserId(user.id);
  if (!vendor) return NextResponse.json({ error: 'Vendedor no encontrado' }, { status: 404 });

  if (!canVendorPublish(vendor)) {
    return NextResponse.json(
      { error: 'Podrás publicar cuando aprobemos tu solicitud de vendedor' },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const { tcg_product_id, condition = 'NM', printing = 'Normal', stock_quantity } = body;
  const language = String(body.language ?? 'EN').trim().toUpperCase();
  const price = Math.round(Number(body.price) * 100) / 100;

  if (!Number.isSafeInteger(tcg_product_id)) {
    return NextResponse.json({ error: 'Selecciona una carta TCG' }, { status: 400 });
  }
  if (!CONDITIONS.some((item) => item.value === condition)) {
    return NextResponse.json({ error: 'Condición inválida' }, { status: 400 });
  }
  if (!LANGUAGES.some((item) => item.value === language)) {
    return NextResponse.json({ error: 'Elige el idioma de la carta' }, { status: 400 });
  }
  if (!Number.isInteger(Number(stock_quantity)) || Number(stock_quantity) < 1) {
    return NextResponse.json({ error: 'Cantidad inválida' }, { status: 400 });
  }
  if (!(price > 0)) {
    return NextResponse.json({ error: 'Escribe el precio de tu carta' }, { status: 400 });
  }

  const card = await getListableCard(tcg_product_id);
  if (!card) {
    return NextResponse.json({ error: 'Esa carta no está en el catálogo' }, { status: 404 });
  }
  const printings = card.printings.map((item) => item.printing);
  if (!(printings.length > 0 ? printings : ['Normal']).includes(printing)) {
    return NextResponse.json({ error: 'Elige una versión de la carta' }, { status: 400 });
  }

  const previousStock = await getAvailableStock(card.id);
  const { offer, error, limit } = await publishOffer(vendor.id, {
    card_id: card.id,
    condition,
    language,
    printing,
    price,
    stock_quantity: Number(stock_quantity),
    source: vendor.is_platform ? 'ecommerce_sync' : 'vendor'
  });

  if (error) return NextResponse.json({ error: PUBLISH_ERRORS[error](limit) }, { status: 403 });

  after(() => notifyIfRestocked(card, previousStock));

  return NextResponse.json({ card, offer }, { status: 201 });
}
