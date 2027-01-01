// Rules of the seller application. No database or network here, so they are easy to test.

export const MAX_PHOTOS = 6;
const MAX_LINKS = 5;
const RFC_REGEX = /^[A-ZÑ&]{3,4}\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[A-Z\d]{3}$/;
// RFCs the SAT reserves for "general public" and foreigners: they identify nobody.
const GENERIC_RFCS = ['XAXX010101000', 'XEXX010101000'];

export const EDITABLE_STATUSES = ['pending_kyc', 'rejected'];

/** What an admin can do, and from which status. */
export const REVIEW_ACTIONS = {
  approve: { from: ['in_review'], to: 'active' },
  reject: { from: ['in_review'], to: 'rejected', needsNote: true },
  suspend: { from: ['active'], to: 'suspended', needsNote: true },
  reinstate: { from: ['suspended'], to: 'active' },
  limits: { from: ['active'], to: 'active' }
};

export class ValidationError extends Error {}

function text(value, label, { min = 1, max = 120 } = {}) {
  const clean = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (clean.length < min) {
    throw new ValidationError(min > 1 ? `${label}: escribe al menos ${min} caracteres` : `${label} es obligatorio`);
  }
  if (clean.length > max) throw new ValidationError(`${label}: máximo ${max} caracteres`);
  return clean;
}

function phone(value, label) {
  const digits = String(value || '').replace(/\D/g, '');
  const local = digits.length === 12 && digits.startsWith('52') ? digits.slice(2) : digits;
  if (local.length !== 10) throw new ValidationError(`${label}: escribe los 10 dígitos`);
  return local;
}

function link(value) {
  let url;
  try {
    url = new URL(String(value).trim());
  } catch {
    throw new ValidationError('Cada enlace debe empezar con https://');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.href.length > 300) {
    throw new ValidationError('Cada enlace debe empezar con https://');
  }
  return url.href;
}

export function normalizeShipFrom(input) {
  const address = input && typeof input === 'object' ? input : {};
  const postalCode = String(address.postal_code || '').trim();
  if (!/^\d{5}$/.test(postalCode)) throw new ValidationError('El código postal debe tener 5 dígitos');
  return {
    name: text(address.name, 'Nombre de quien envía'),
    street: text(address.street, 'Calle'),
    number: address.number ? text(String(address.number), 'Número', { max: 20 }) : '',
    city: text(address.city, 'Ciudad'),
    state: text(address.state, 'Estado'),
    postal_code: postalCode,
    phone: phone(address.phone, 'Teléfono de origen')
  };
}

/** Cleans the fields that were sent. Fields that were not sent are left alone. */
export function normalizeApplication(input = {}) {
  const changes = {};
  if (input.display_name !== undefined) {
    changes.display_name = text(input.display_name, 'Nombre de la tienda', { min: 3, max: 60 });
  }
  if (input.contact_phone !== undefined) changes.contact_phone = phone(input.contact_phone, 'Teléfono');
  if (input.about !== undefined) changes.about = text(input.about, 'Qué vendes', { min: 20, max: 1000 });
  if (input.fiscal_name !== undefined) changes.fiscal_name = text(input.fiscal_name, 'Nombre fiscal');
  if (input.rfc !== undefined) {
    const rfc = String(input.rfc || '').toUpperCase().replace(/[\s-]/g, '');
    if (!RFC_REGEX.test(rfc) || GENERIC_RFCS.includes(rfc)) throw new ValidationError('El RFC no es válido');
    changes.rfc = rfc;
  }
  if (input.links !== undefined) {
    if (!Array.isArray(input.links)) throw new ValidationError('Enlaces no válidos');
    const links = input.links.filter((value) => String(value || '').trim());
    if (links.length > MAX_LINKS) throw new ValidationError(`Máximo ${MAX_LINKS} enlaces`);
    changes.links = [...new Set(links.map(link))];
  }
  return changes;
}

/** What is asked before an admin looks at the application. */
export function getRequirements(vendor, user) {
  const has = Boolean;
  return [
    { key: 'email', label: 'Confirmar tu correo', done: has(user?.is_verified) },
    {
      key: 'profile',
      label: 'Nombre de la tienda, teléfono y qué vendes',
      done: has(vendor.display_name && vendor.contact_phone && vendor.about)
    },
    {
      key: 'evidence',
      label: 'Un enlace a tus redes o tienda, o fotos de tu inventario',
      done: vendor.links.length + vendor.inventory_photos.length > 0
    },
    { key: 'fiscal', label: 'RFC y nombre fiscal', done: has(vendor.rfc && vendor.fiscal_name) },
    { key: 'ship_from', label: 'Dirección de origen de tus envíos', done: has(vendor.ship_from?.postal_code) },
    { key: 'stripe', label: 'Identidad y cuenta bancaria en Stripe', done: has(vendor.details_submitted) }
  ];
}

/** Empty means "no limit". */
export function normalizeLimits(input = {}) {
  const read = (value, label, isInteger) => {
    if (value === '' || value === null) return null;
    const number = Number(value);
    if (!(number > 0) || number > 9_999_999 || (isInteger && !Number.isInteger(number))) {
      throw new ValidationError(`${label} no es válido`);
    }
    return number;
  };
  const limits = {};
  if (input.max_active_offers !== undefined) {
    limits.max_active_offers = read(input.max_active_offers, 'El máximo de ofertas', true);
  }
  if (input.max_offer_price !== undefined) {
    limits.max_offer_price = read(input.max_offer_price, 'El precio máximo', false);
  }
  return limits;
}
