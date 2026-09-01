import { query, mapRow } from './index';

function formatUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    first_name: row.first_name,
    last_name: row.last_name,
    phone: row.phone,
    role: row.role,
    is_active: row.is_active,
    is_verified: row.is_verified,
    is_admin: row.role === 'admin' || row.role === 'superadmin',
    terms_accepted_at: row.terms_accepted_at,
    last_login_at: row.last_login_at,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

export async function getUserById(id) {
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [id]);
  return formatUser(mapRow(rows[0]));
}

export async function getUserByEmail(email) {
  const { rows } = await query(
    'SELECT * FROM users WHERE email = $1',
    [email.toLowerCase()]
  );
  const row = rows[0];
  if (!row) return null;
  return { ...formatUser(row), password_hash: row.password_hash };
}

export async function createUser(data) {
  const { rows } = await query(
    `INSERT INTO users (email, password_hash, first_name, last_name, phone, role, is_active, is_verified, terms_accepted_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      data.email.toLowerCase(),
      data.password_hash,
      data.first_name,
      data.last_name,
      data.phone || null,
      data.role || 'user',
      data.is_active !== false,
      data.is_verified === true,
      data.terms_accepted_at || null
    ]
  );
  return formatUser(rows[0]);
}

export async function updateUser(id, updates) {
  const fields = [];
  const values = [];
  let idx = 1;

  const allowed = [
    'first_name', 'last_name', 'phone', 'role', 'is_active',
    'is_verified', 'last_login_at', 'password_hash'
  ];

  for (const key of allowed) {
    if (updates[key] !== undefined) {
      fields.push(`${key} = $${idx}`);
      values.push(updates[key]);
      idx += 1;
    }
  }

  if (fields.length === 0) return getUserById(id);

  fields.push(`updated_at = NOW()`);
  values.push(id);

  const { rows } = await query(
    `UPDATE users SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
    values
  );
  return formatUser(rows[0]);
}

export async function listUsers({ limit = 50, offset = 0 } = {}) {
  const { rows } = await query(
    'SELECT * FROM users ORDER BY created_at DESC LIMIT $1 OFFSET $2',
    [limit, offset]
  );
  return rows.map(formatUser);
}
