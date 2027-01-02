import { query, mapRow, isUuid, toPage, toLimit, buildPagination } from './index';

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
    is_partner: row.is_partner === true,
    is_admin: row.role === 'admin' || row.role === 'superadmin',
    terms_accepted_at: row.terms_accepted_at,
    last_login_at: row.last_login_at,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

// Being a partner is not a role: a buyer, a seller or an admin can also be one.
const USER_WITH_PARTNER = `SELECT u.*, EXISTS (SELECT 1 FROM partners p WHERE p.user_id = u.id AND p.is_active) AS is_partner
  FROM users u`;

export async function getUserById(id) {
  if (!isUuid(id)) return null;
  const { rows } = await query(`${USER_WITH_PARTNER} WHERE u.id = $1`, [id]);
  return formatUser(mapRow(rows[0]));
}

export async function getUserByEmail(email) {
  const { rows } = await query(
    `${USER_WITH_PARTNER} WHERE u.email = $1`,
    [email.toLowerCase()]
  );
  const row = rows[0];
  if (!row) return null;
  return { ...formatUser(row), password_hash: row.password_hash };
}

export async function createUser(data, client = { query }) {
  const { rows } = await client.query(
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

const USER_SORT_FIELDS = ['created_at', 'last_login_at', 'email', 'first_name', 'last_name'];
const USER_STATUS_FILTERS = {
  active: 'is_active',
  inactive: 'NOT is_active',
  verified: 'is_verified',
  unverified: 'NOT is_verified'
};

export async function listUsersAdmin(options = {}) {
  const page = toPage(options.page);
  const limit = toLimit(options.limit);
  const sortBy = USER_SORT_FIELDS.includes(options.sortBy) ? options.sortBy : 'created_at';
  const sortOrder = String(options.sortOrder).toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

  const conditions = [USER_STATUS_FILTERS[options.status] || 'true'];
  const params = [];
  const search = String(options.search || '').trim();
  if (search) {
    params.push(`%${search}%`);
    conditions.push("(email || ' ' || first_name || ' ' || last_name) ILIKE $1");
  }
  const where = `WHERE ${conditions.join(' AND ')}`;

  const [list, totals] = await Promise.all([
    query(
      `SELECT * FROM users ${where}
       ORDER BY ${sortBy} ${sortOrder} NULLS LAST, id
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit]
    ),
    query(
      `SELECT COUNT(*) AS total_users,
              COUNT(*) FILTER (WHERE is_active) AS active_users,
              COUNT(*) FILTER (WHERE is_verified) AS verified_users,
              COUNT(*) FILTER (WHERE last_login_at >= NOW() - INTERVAL '30 days') AS recent_users
       FROM users ${where}`,
      params
    )
  ]);

  const stats = totals.rows[0];
  return {
    users: list.rows.map(formatUser),
    pagination: buildPagination(stats.total_users, page, limit),
    stats
  };
}

export async function setPasswordResetToken(userId, { tokenHash, expiresAt }) {
  await query(
    `UPDATE users SET reset_password_token_hash = $2, reset_password_expires_at = $3, updated_at = NOW()
     WHERE id = $1`,
    [userId, tokenHash, expiresAt]
  );
}

const VALID_RESET_TOKEN = `reset_password_token_hash = $1
  AND reset_password_expires_at > NOW() AND is_active`;

export async function getUserByResetTokenHash(tokenHash) {
  const { rows } = await query(`SELECT * FROM users WHERE ${VALID_RESET_TOKEN}`, [tokenHash]);
  return formatUser(rows[0]);
}

/** The link arrived by email, so it also confirms the address. Changes the password and burns the token in one statement, so a link works only once. */
export async function resetPasswordWithToken(tokenHash, newPasswordHash) {
  const { rows } = await query(
    `UPDATE users SET password_hash = $2, reset_password_token_hash = NULL,
       reset_password_expires_at = NULL, is_verified = true, updated_at = NOW()
     WHERE ${VALID_RESET_TOKEN}
     RETURNING *`,
    [tokenHash, newPasswordHash]
  );
  return formatUser(rows[0]);
}

export async function setEmailVerificationToken(userId, { tokenHash, expiresAt }) {
  await query(
    `UPDATE users SET email_verification_token_hash = $2, email_verification_expires_at = $3, updated_at = NOW()
     WHERE id = $1`,
    [userId, tokenHash, expiresAt]
  );
}

/** Confirms the email. The token stays until it expires, so opening the link twice is not an error. */
export async function verifyEmailByTokenHash(tokenHash) {
  const { rows } = await query(
    `UPDATE users SET is_verified = true, updated_at = NOW()
     WHERE email_verification_token_hash = $1 AND email_verification_expires_at > NOW() AND is_active
     RETURNING *`,
    [tokenHash]
  );
  return formatUser(rows[0]);
}
