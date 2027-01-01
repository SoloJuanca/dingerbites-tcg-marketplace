import { query, withTransaction, isUuid } from './index';

const FIELDS = [
  'address_type', 'is_default', 'first_name', 'last_name', 'company', 'address_line_1',
  'address_line_2', 'city', 'state', 'postal_code', 'country', 'phone'
];

export async function listAddresses(userId) {
  const { rows } = await query(
    'SELECT * FROM user_addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC',
    [userId]
  );
  return rows;
}

async function clearDefault(client, userId, addressType) {
  await client.query(
    `UPDATE user_addresses SET is_default = false, updated_at = NOW()
     WHERE user_id = $1 AND address_type = $2 AND is_default`,
    [userId, addressType]
  );
}

export async function createAddress(userId, data) {
  const address = {
    address_type: data.address_type || 'shipping',
    is_default: Boolean(data.is_default),
    first_name: data.first_name,
    last_name: data.last_name,
    company: data.company || null,
    address_line_1: data.address_line_1,
    address_line_2: data.address_line_2 || null,
    city: data.city,
    state: data.state,
    postal_code: data.postal_code,
    country: data.country || 'Mexico',
    phone: data.phone || null
  };

  return withTransaction(async (client) => {
    if (address.is_default) await clearDefault(client, userId, address.address_type);
    const { rows } = await client.query(
      `INSERT INTO user_addresses (user_id, ${FIELDS.join(', ')})
       VALUES ($1, ${FIELDS.map((_, i) => `$${i + 2}`).join(', ')})
       RETURNING *`,
      [userId, ...FIELDS.map((field) => address[field])]
    );
    return rows[0];
  });
}

export async function updateAddress(userId, addressId, changes) {
  if (!isUuid(addressId)) return null;

  return withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT * FROM user_addresses WHERE id = $1 AND user_id = $2 FOR UPDATE',
      [addressId, userId]
    );
    if (!rows[0]) return null;

    const next = { ...rows[0] };
    for (const field of FIELDS) {
      if (changes[field] !== undefined && changes[field] !== null) next[field] = changes[field];
    }
    next.is_default = Boolean(next.is_default);
    if (next.is_default) await clearDefault(client, userId, next.address_type);

    const updated = await client.query(
      `UPDATE user_addresses
       SET ${FIELDS.map((field, i) => `${field} = $${i + 2}`).join(', ')}, updated_at = NOW()
       WHERE id = $1 RETURNING *`,
      [addressId, ...FIELDS.map((field) => next[field])]
    );
    return updated.rows[0];
  });
}

export async function deleteAddress(userId, addressId) {
  if (!isUuid(addressId)) return false;
  const { rowCount } = await query(
    'DELETE FROM user_addresses WHERE id = $1 AND user_id = $2',
    [addressId, userId]
  );
  return rowCount > 0;
}
