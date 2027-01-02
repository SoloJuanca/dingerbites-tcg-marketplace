// Builds an order from the cart. Prices, stock and seller always come from the database.
import { query, isUuid } from './db/index';
import { createPendingOrder } from './db/payments';
import { getSettings } from './db/settings';
import { defaultTcgPackage, quoteShipment } from './envia';
import { calculateDeductions, round2 } from './money';
import { startPayment } from './payments';

const SHIPPING_FALLBACK = 89;
const MAX_LINES = 100;
/** How long the cards are kept for a buyer who has not paid yet. */
const HOLD_MS = { card: 30 * 60 * 1000, spei: 24 * 60 * 60 * 1000 };

export class CheckoutError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const text = (value, max = 120) => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max);

export function normalizeContact(body = {}) {
  const input = body.shipping_address || {};
  const contact = { name: text(body.customer_name), email: text(body.customer_email, 200).toLowerCase() };
  const phone = String(input.phone || '').replace(/\D/g, '').slice(-10);
  const address = {
    name: contact.name, email: contact.email, phone,
    street: text(input.street), number: text(input.number, 20), district: text(input.district),
    city: text(input.city), state: text(input.state), postal_code: text(input.postal_code, 5), country: 'MX'
  };
  if (contact.name.length < 3) throw new CheckoutError('Escribe tu nombre completo');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) throw new CheckoutError('El correo no es válido');
  if (phone.length !== 10) throw new CheckoutError('El teléfono debe tener 10 dígitos');
  if (!/^\d{5}$/.test(address.postal_code)) throw new CheckoutError('El código postal debe tener 5 dígitos');
  if (!address.street || !address.city || !address.state) throw new CheckoutError('Completa tu dirección');
  return { ...contact, address };
}

async function quoteSlice(slice, address) {
  try {
    const quote = await quoteShipment({ origin: slice.ship_from, destination: address, packages: defaultTcgPackage() });
    const option = quote.quotes?.[0] || quote.data?.[0];
    const price = round2(option?.price ?? option?.totalPrice);
    return price > 0 ? price : SHIPPING_FALLBACK;
  } catch (error) {
    console.error('Could not quote the shipping:', error.message);
    return SHIPPING_FALLBACK;
  }
}

/** One package per seller, with its shipping and what will be taken from the seller. */
export async function prepareCheckout({ items, address, user = null }) {
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_LINES) throw new CheckoutError('Tu carrito está vacío');
  const quantities = new Map();
  for (const line of items) {
    const quantity = Number(line?.quantity);
    if (!isUuid(line?.offer_id) || !Number.isInteger(quantity) || quantity < 1) throw new CheckoutError('Una de las cantidades no es válida');
    quantities.set(line.offer_id, (quantities.get(line.offer_id) || 0) + quantity);
  }

  const settings = await getSettings();
  const { rows: offers } = await query(
    `SELECT o.*, c.name AS card_name, v.display_name, v.is_platform, v.ship_from, v.fee_percent_override, v.user_id AS vendor_user_id,
            ps.ship_from AS platform_ship_from
     FROM sellable_offers o JOIN cards c ON c.id = o.card_id JOIN vendors v ON v.id = o.vendor_id
     CROSS JOIN platform_settings ps WHERE o.id = ANY($1) AND ps.id = 'default' ORDER BY o.id`,
    [[...quantities.keys()]]
  );
  if (offers.length !== quantities.size) throw new CheckoutError('Una de las cartas ya no está a la venta. Revisa tu carrito.', 409);

  const slices = new Map();
  for (const offer of offers) {
    const quantity = quantities.get(offer.id);
    if (offer.stock_quantity - offer.reserved_quantity < quantity) {
      throw new CheckoutError(`Ya no hay suficientes piezas de ${offer.card_name}`, 409);
    }
    // Buying from yourself would turn a card into cash.
    if (user && !offer.is_platform && offer.vendor_user_id === user.id) throw new CheckoutError('No puedes comprar tus propias cartas');
    if (!slices.has(offer.vendor_id)) {
      slices.set(offer.vendor_id, {
        vendor_id: offer.vendor_id,
        vendor_name: offer.display_name,
        is_platform: offer.is_platform,
        ship_from: offer.ship_from || offer.platform_ship_from || address,
        feePercent: offer.fee_percent_override ?? settings.platform_fee_percent,
        items: []
      });
    }
    slices.get(offer.vendor_id).items.push({
      offer_id: offer.id,
      card_id: offer.card_id,
      card_name: offer.card_name,
      condition: offer.condition,
      language: offer.language,
      finish: offer.printing,
      quantity,
      unit_price: offer.price,
      line_total: round2(offer.price * quantity)
    });
  }

  const result = await Promise.all([...slices.values()].map(async ({ ship_from: _origin, feePercent, ...slice }) => {
    const subtotal = round2(slice.items.reduce((sum, item) => sum + item.line_total, 0));
    const shipping = await quoteSlice({ ship_from: _origin }, address);
    const deductions = slice.is_platform ? {} : calculateDeductions(subtotal, {
      feePercent, isrPercent: settings.isr_withholding_percent, ivaPercent: settings.iva_withholding_percent
    });
    return { ...slice, subtotal, shipping_amount: shipping, total: round2(subtotal + shipping), ...deductions };
  }));

  const sum = (key) => round2(result.reduce((total, slice) => total + slice[key], 0));
  const totals = { subtotal: sum('subtotal'), shipping_total: sum('shipping_amount'), total: sum('total') };
  if (totals.subtotal < settings.min_order_amount) {
    throw new CheckoutError(`La compra mínima es de $${settings.min_order_amount} MXN, sin contar el envío`);
  }
  return { slices: result, ...totals };
}

/** What the buyer sees before paying. Fees of the seller stay out of it. */
export const toQuote = ({ slices, ...totals }) => ({
  ...totals,
  packages: slices.map((slice) => ({
    vendor_name: slice.vendor_name, subtotal: slice.subtotal, shipping_amount: slice.shipping_amount, total: slice.total
  }))
});

/** Saves the order and returns where the buyer goes next. */
export async function startCheckout({ items, contact, method, expectedTotal, user, baseUrl }) {
  if (!Object.hasOwn(HOLD_MS, method)) throw new CheckoutError('Elige cómo quieres pagar');
  const { slices, ...totals } = await prepareCheckout({ items, address: contact.address, user });
  if (totals.total !== Number(expectedTotal)) {
    throw new CheckoutError('El total cambió. Revísalo antes de pagar.', 409);
  }

  try {
    const { order, payment } = await createPendingOrder({
      method,
      expiresAt: new Date(Date.now() + HOLD_MS[method]),
      order: {
        ...totals, slices, user_id: user?.id, customer_name: contact.name, customer_email: contact.email,
        shipping_address: contact.address
      }
    });
    const successPath = `/checkout/success?pedido=${order.id}&clave=${order.access_key}`;
    const saved = await startPayment({ payment, order, returnUrl: `${baseUrl}${successPath}` });
    return { order_number: order.order_number, redirect_url: saved.redirect_url || successPath };
  } catch (error) {
    if (error.code === 'INSUFFICIENT_STOCK') throw new CheckoutError('Alguien más acaba de apartar una de tus cartas', 409);
    throw error;
  }
}
