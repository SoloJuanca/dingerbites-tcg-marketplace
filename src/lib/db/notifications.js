import { query, isUuid, toPage, toLimit, buildPagination } from './index';

export async function createNotification({ userId, type = 'general', title, message, link = null, metadata = {} }) {
  const { rows } = await query(
    `INSERT INTO notifications (user_id, type, title, message, link, metadata)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [userId, type, title, message, link, JSON.stringify(metadata)]
  );
  return rows[0];
}

export async function notifyAdmins({ type = 'general', title, message, link = null, metadata = {} }) {
  await query(
    `INSERT INTO notifications (user_id, type, title, message, link, metadata)
     SELECT id, $1, $2, $3, $4, $5 FROM users
     WHERE is_active AND role IN ('admin', 'superadmin')`,
    [type, title, message, link, JSON.stringify(metadata)]
  );
}

export async function listNotificationsForUser(userId, options = {}) {
  const page = toPage(options.page);
  const limit = toLimit(options.limit);
  const filter = options.unreadOnly ? 'AND NOT is_read' : '';

  const [list, counts] = await Promise.all([
    query(
      `SELECT * FROM notifications WHERE user_id = $1 ${filter}
       ORDER BY created_at DESC, id LIMIT $2 OFFSET $3`,
      [userId, limit, (page - 1) * limit]
    ),
    query(
      `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE NOT is_read) AS unread
       FROM notifications WHERE user_id = $1`,
      [userId]
    )
  ]);

  const { total, unread } = counts.rows[0];
  return {
    notifications: list.rows,
    unreadCount: unread,
    pagination: buildPagination(options.unreadOnly ? unread : total, page, limit)
  };
}

/** Without ids it marks everything as read. */
export async function markNotificationsAsRead(userId, notificationIds = []) {
  const ids = notificationIds.filter(isUuid);
  if (notificationIds.length > 0 && ids.length === 0) return 0;

  const { rowCount } = await query(
    `UPDATE notifications SET is_read = true, read_at = NOW()
     WHERE user_id = $1 AND NOT is_read AND ($2::uuid[] IS NULL OR id = ANY($2::uuid[]))`,
    [userId, ids.length > 0 ? ids : null]
  );
  return rowCount;
}
