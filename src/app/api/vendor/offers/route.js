import { NextResponse, after } from 'next/server';
import { authenticateVendor } from '../../../../lib/auth';
import { getVendorByUserId, canVendorPublish } from '../../../../lib/db/vendors';
import { upsertCard } from '../../../../lib/db/cards';
import { publishOffer } from '../../../../lib/db/offers';
import { getAvailableStock } from '../../../../lib/db/savedCards';
import { notifyIfRestocked } from '../../../../lib/stockAlerts';
import { getTcgMarketPriceMxn } from '../../../../lib/tcgMarketPrice';

const CONDITIONS = ['NM', 'LP', 'MP', 'HP', 'DM', 'SEALED', 'OPENED'];
const FINISHES = ['normal', 'foil', 'reverse_holo'];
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

  const body = await request.json();
  const {
    tcg_product_id,
    tcg_category_id,
    tcg_group_id,
    tcg_category_name,
    tcg_group_name,
    name,
    image_url,
    condition = 'NM',
    language = 'EN',
    finish = 'normal',
    price,
    stock_quantity
  } = body;

  if (!tcg_product_id || !name) {
    return NextResponse.json({ error: 'Selecciona una carta TCG' }, { status: 400 });
  }
  if (!CONDITIONS.includes(condition)) {
    return NextResponse.json({ error: 'Condición inválida' }, { status: 400 });
  }
  if (!FINISHES.includes(finish)) {
    return NextResponse.json({ error: 'Acabado inválido' }, { status: 400 });
  }
  if (!Number.isInteger(Number(stock_quantity)) || Number(stock_quantity) < 1) {
    return NextResponse.json({ error: 'Cantidad inválida' }, { status: 400 });
  }

  let finalPrice = Number(price);
  if (!finalPrice || finalPrice <= 0) {
    finalPrice = await getTcgMarketPriceMxn({
      tcg_product_id,
      tcg_sub_type_name: finish === 'foil' ? 'Foil' : 'Normal'
    });
  }
  if (!finalPrice || finalPrice <= 0) {
    return NextResponse.json({ error: 'Precio inválido' }, { status: 400 });
  }

  const card = await upsertCard({
    tcg_product_id,
    tcg_category_id,
    tcg_group_id,
    tcg_category_name,
    tcg_group_name,
    name,
    image_url
  });

  const previousStock = await getAvailableStock(card.id);
  const { offer, error, limit } = await publishOffer(vendor.id, {
    card_id: card.id,
    condition,
    language,
    finish,
    price: finalPrice,
    stock_quantity: Number(stock_quantity),
    source: vendor.is_platform ? 'ecommerce_sync' : 'vendor'
  });

  if (error) return NextResponse.json({ error: PUBLISH_ERRORS[error](limit) }, { status: 403 });

  after(() => notifyIfRestocked(card, previousStock));

  return NextResponse.json({ card, offer }, { status: 201 });
}
