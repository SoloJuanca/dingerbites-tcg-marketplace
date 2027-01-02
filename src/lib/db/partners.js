import { createHash, randomBytes } from 'crypto';
import { query, withTransaction, isUuid } from './index';
import { createUser } from './users';
import { ValidationError } from '../vendorApplication';

export const INVITATION_DAYS = 14;

const hashToken = (token) => createHash('sha256').update(String(token)).digest('hex');
const toSlug = (value, fallback) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-$/, '') || fallback;
const randomSuffix = () => randomBytes(3).toString('hex');

// Invitations

const INVITATION_COLUMNS = 'id, email, display_name, expires_at, accepted_at, created_at, expires_at < NOW() AS is_expired';

/** Creates the link, or replaces it if that email already has an open invitation. The token is only returned here. */
export async function createInvitation({ email, displayName, adminUserId }) {
  const { rows: partners } = await query(
    'SELECT 1 FROM partners p JOIN users u ON u.id = p.user_id WHERE u.email = $1',
    [email]
  );
  if (partners.length > 0) throw new ValidationError('Esa cuenta ya es partner');

  const token = randomBytes(32).toString('hex');
  const { rows } = await query(
    `INSERT INTO partner_invitations (email, display_name, token_hash, invited_by, expires_at)
     VALUES ($1, $2, $3, $4, NOW() + $5 * INTERVAL '1 day')
     ON CONFLICT (email) WHERE accepted_at IS NULL DO UPDATE SET
       display_name = EXCLUDED.display_name, token_hash = EXCLUDED.token_hash,
       invited_by = EXCLUDED.invited_by, expires_at = EXCLUDED.expires_at, created_at = NOW()
     RETURNING ${INVITATION_COLUMNS}`,
    [email, displayName, hashToken(token), adminUserId, INVITATION_DAYS]
  );
  return { invitation: rows[0], token };
}

export async function listOpenInvitations() {
  const { rows } = await query(
    `SELECT ${INVITATION_COLUMNS}, EXISTS (SELECT 1 FROM users u WHERE u.email = i.email) AS has_account
     FROM partner_invitations i WHERE accepted_at IS NULL ORDER BY created_at DESC LIMIT 200`
  );
  return rows;
}

/** The link stops working. An accepted invitation cannot be cancelled: turn the partner off instead. */
export async function cancelInvitation(id) {
  if (!isUuid(id)) return false;
  const { rowCount } = await query('DELETE FROM partner_invitations WHERE id = $1 AND accepted_at IS NULL', [id]);
  return rowCount > 0;
}

const OPEN_INVITATION = 'token_hash = $1 AND accepted_at IS NULL AND expires_at > NOW()';

export async function getInvitationByToken(token) {
  const { rows } = await query(
    `SELECT email, display_name, EXISTS (SELECT 1 FROM users u WHERE u.email = i.email) AS has_account
     FROM partner_invitations i WHERE ${OPEN_INVITATION}`,
    [hashToken(token)]
  );
  return rows[0] || null;
}

/**
 * Turns an account into a partner. The link alone is not enough for an account that exists: its
 * owner has to be signed in, so `user` must have the invited email. Without `user`, creates it.
 * @returns the partner, or null if the link is no longer valid
 */
export async function acceptInvitation(token, { user = null, newAccount = null }) {
  return withTransaction(async (client) => {
    const { rows: [invitation] } = await client.query(
      `SELECT * FROM partner_invitations WHERE ${OPEN_INVITATION} FOR UPDATE`,
      [hashToken(token)]
    );
    if (!invitation) return null;
    if (user && user.email !== invitation.email) {
      throw new ValidationError(`Esta invitación es para ${invitation.email}. Inicia sesión con esa cuenta.`);
    }
    const owner = user || (await createUser({ ...newAccount, email: invitation.email }, client));

    const base = toSlug(invitation.display_name, 'partner');
    const { rows: taken } = await client.query('SELECT 1 FROM partners WHERE slug = $1', [base]);
    const { rows: [partner] } = await client.query(
      'INSERT INTO partners (user_id, slug, display_name) VALUES ($1, $2, $3) RETURNING *',
      [owner.id, taken.length > 0 ? `${base}-${randomSuffix()}` : base, invitation.display_name]
    );
    await client.query(
      'UPDATE partner_invitations SET accepted_at = NOW(), accepted_by = $2 WHERE id = $1',
      [invitation.id, owner.id]
    );
    return partner;
  });
}

// Partners

export async function getPartnerByUserId(userId) {
  const { rows } = await query('SELECT * FROM partners WHERE user_id = $1', [userId]);
  return rows[0] || null;
}

export async function getActivePartnerBySlug(slug) {
  const { rows } = await query(
    'SELECT id, slug, display_name, bio, avatar_url, cover_url, games, links FROM partners WHERE slug = $1 AND is_active',
    [slug]
  );
  return rows[0] || null;
}

export async function listActivePartners(limit = 100) {
  const { rows } = await query(
    `SELECT id, slug, display_name, bio, avatar_url, games FROM partners
     WHERE is_active ORDER BY created_at, id LIMIT $1`,
    [limit]
  );
  return rows;
}

export async function listPartnersAdmin() {
  const { rows } = await query(
    `SELECT p.id, p.slug, p.display_name, p.is_active, p.created_at, u.email,
            (SELECT COUNT(*) FROM partner_posts WHERE partner_id = p.id AND is_published) AS posts,
            (SELECT COUNT(*) FROM decks WHERE partner_id = p.id AND is_published) AS decks
     FROM partners p JOIN users u ON u.id = p.user_id ORDER BY p.created_at DESC LIMIT 500`
  );
  return rows;
}

export async function setPartnerActive(id, isActive) {
  if (!isUuid(id)) return false;
  const { rowCount } = await query('UPDATE partners SET is_active = $2, updated_at = NOW() WHERE id = $1', [id, isActive]);
  return rowCount > 0;
}

/** The address (slug) never changes, so shared links keep working. */
export async function updatePartner(id, profile) {
  const { rows } = await query(
    `UPDATE partners SET display_name = $2, bio = $3, avatar_url = $4, cover_url = $5, games = $6, links = $7, updated_at = NOW()
     WHERE id = $1 RETURNING *`,
    [id, profile.display_name, profile.bio, profile.avatar_url, profile.cover_url, profile.games, profile.links]
  );
  return rows[0] || null;
}

// Posts

const POST_FIELDS = ['title', 'body', 'cover_url', 'video_url', 'game', 'is_published'];
const POST_COLUMNS = `post.id, post.slug, post.kind, post.title, post.cover_url, post.video_url, post.game, post.published_at,
  p.slug AS partner_slug, p.display_name AS partner_name, p.avatar_url AS partner_avatar`;
const PUBLIC_POSTS = `FROM partner_posts post JOIN partners p ON p.id = post.partner_id
  WHERE post.is_published AND post.hidden_at IS NULL AND p.is_active`;

/** Newest first. The body is cut: the cards only show its first words. */
export async function listPublicPosts({ partnerId = null, limit = 60 } = {}) {
  const { rows } = await query(
    `SELECT ${POST_COLUMNS}, left(post.body, 600) AS body ${PUBLIC_POSTS}
       AND ($1::uuid IS NULL OR p.id = $1) ORDER BY post.published_at DESC, post.id LIMIT $2`,
    [partnerId, limit]
  );
  return rows;
}

export async function getPublicPost(partnerSlug, slug) {
  const { rows } = await query(`SELECT ${POST_COLUMNS}, post.body ${PUBLIC_POSTS} AND p.slug = $1 AND post.slug = $2`, [partnerSlug, slug]);
  return rows[0] || null;
}

export async function listOwnPosts(partnerId) {
  const { rows } = await query(
    'SELECT * FROM partner_posts WHERE partner_id = $1 ORDER BY created_at DESC LIMIT 500',
    [partnerId]
  );
  return rows;
}

export async function getOwnPost(id, partnerId) {
  if (!isUuid(id)) return null;
  const { rows } = await query('SELECT * FROM partner_posts WHERE id = $1 AND partner_id = $2', [id, partnerId]);
  return rows[0] || null;
}

export async function createPost(partnerId, post) {
  const { rows } = await query(
    `INSERT INTO partner_posts (partner_id, slug, kind, ${POST_FIELDS.join(', ')}, published_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $9 THEN NOW() END) RETURNING *`,
    [partnerId, `${toSlug(post.title, post.kind)}-${randomSuffix()}`, post.kind, ...POST_FIELDS.map((field) => post[field])]
  );
  return rows[0];
}

export async function updatePost(id, partnerId, post) {
  const { rows } = await query(
    `UPDATE partner_posts SET ${POST_FIELDS.map((field, i) => `${field} = $${i + 3}`).join(', ')}, updated_at = NOW(),
       published_at = CASE WHEN $8 THEN COALESCE(published_at, NOW()) ELSE published_at END
     WHERE id = $1 AND partner_id = $2 RETURNING *`,
    [id, partnerId, ...POST_FIELDS.map((field) => post[field])]
  );
  return rows[0] || null;
}

export async function deletePost(id, partnerId) {
  if (!isUuid(id)) return false;
  const { rowCount } = await query('DELETE FROM partner_posts WHERE id = $1 AND partner_id = $2', [id, partnerId]);
  return rowCount > 0;
}

// Moderation: what partners publish goes live at once, and an admin can hide it.

const HIDEABLE = { post: 'partner_posts', deck: 'decks' };

export async function listPublishedContent(limit = 50) {
  const { rows } = await query(
    `SELECT c.*, p.display_name AS partner_name FROM (
       SELECT 'post' AS type, post.id, post.kind, post.title, post.hidden_at, post.published_at AS date, post.partner_id,
              '/partners/' || owner.slug || '/' || post.slug AS path
       FROM partner_posts post JOIN partners owner ON owner.id = post.partner_id WHERE post.is_published
       UNION ALL
       SELECT 'deck', id, 'deck', name, hidden_at, created_at, partner_id, '/decks/' || slug
       FROM decks WHERE is_published AND partner_id IS NOT NULL
     ) c JOIN partners p ON p.id = c.partner_id ORDER BY c.date DESC LIMIT $1`,
    [limit]
  );
  return rows;
}

export async function setContentHidden(type, id, isHidden) {
  if (!Object.hasOwn(HIDEABLE, type) || !isUuid(id)) return false;
  const { rowCount } = await query(
    `UPDATE ${HIDEABLE[type]} SET hidden_at = CASE WHEN $2 THEN NOW() END WHERE id = $1 AND partner_id IS NOT NULL`,
    [id, isHidden]
  );
  return rowCount > 0;
}
