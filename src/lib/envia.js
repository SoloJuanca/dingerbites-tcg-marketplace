const ENVIA_API_URL = process.env.ENVIA_API_URL || 'https://api.envia.com';
const ENVIA_API_KEY = process.env.ENVIA_API_KEY || '';

export function isEnviaConfigured() {
  return Boolean(ENVIA_API_KEY);
}

function normalizeAddress(addr) {
  return {
    name: addr.name || '',
    company: addr.company || '',
    email: addr.email || '',
    phone: addr.phone || '',
    street: addr.street || addr.line1 || '',
    number: addr.number || addr.street_number || '',
    district: addr.district || addr.neighborhood || '',
    city: addr.city || '',
    state: addr.state || '',
    country: addr.country || 'MX',
    postalCode: addr.postal_code || addr.postalCode || ''
  };
}

export async function quoteShipment({ origin, destination, packages }) {
  if (!isEnviaConfigured()) {
    const weight = packages?.[0]?.weight || 0.1;
    const base = weight <= 0.2 ? 89 : 120;
    return {
      mocked: true,
      quotes: [{
        carrier: 'Estafeta',
        service: 'Economico',
        price: base,
        currency: 'MXN',
        delivery_days: 5
      }]
    };
  }

  const res = await fetch(`${ENVIA_API_URL}/ship/rate/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ENVIA_API_KEY}`
    },
    body: JSON.stringify({
      origin: normalizeAddress(origin),
      destination: normalizeAddress(destination),
      packages: packages || [{ weight: 0.1, length: 15, width: 10, height: 2, content: 'TCG cards' }],
      currency: 'MXN'
    })
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`envia quote failed: ${err}`);
  }

  return res.json();
}

export async function createShipmentLabel({ origin, destination, packages, carrier, service }) {
  if (!isEnviaConfigured()) {
    return {
      mocked: true,
      shipmentId: `MOCK-${Date.now()}`,
      trackingNumber: `MOCK${Date.now()}`,
      labelUrl: null,
      cost: packages?.[0]?.weight <= 0.2 ? 89 : 120
    };
  }

  const res = await fetch(`${ENVIA_API_URL}/ship/generate/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ENVIA_API_KEY}`
    },
    body: JSON.stringify({
      origin: normalizeAddress(origin),
      destination: normalizeAddress(destination),
      packages,
      carrier,
      service
    })
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`envia label failed: ${err}`);
  }

  return res.json();
}

export async function getShipmentTracking(trackingNumber) {
  if (!isEnviaConfigured()) {
    return { mocked: true, status: 'in_transit', trackingNumber };
  }

  const res = await fetch(`${ENVIA_API_URL}/ship/generaltrack/${trackingNumber}`, {
    headers: { Authorization: `Bearer ${ENVIA_API_KEY}` }
  });

  if (!res.ok) return null;
  return res.json();
}

export function defaultTcgPackage({ sealed = false } = {}) {
  if (sealed) {
    return [{ weight: 0.3, length: 20, width: 15, height: 5, content: 'TCG sealed product' }];
  }
  return [{ weight: 0.05, length: 15, width: 10, height: 1, content: 'TCG single card' }];
}
