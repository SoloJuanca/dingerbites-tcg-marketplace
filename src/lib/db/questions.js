import { query, isUuid, toPage, toLimit, buildPagination } from './index';

const QUESTION_DETAILS = `
  SELECT q.*, q.card_id AS product_id, c.name AS product_name, c.slug AS product_slug,
         u.email AS user_email, TRIM(u.first_name || ' ' || u.last_name) AS user_name,
         TRIM(a.first_name || ' ' || a.last_name) AS answered_by_name
  FROM card_questions q
  JOIN cards c ON c.id = q.card_id
  JOIN users u ON u.id = q.user_id
  LEFT JOIN users a ON a.id = q.answered_by`;

export async function createQuestion({ cardId, userId, question }) {
  const { rows } = await query(
    'INSERT INTO card_questions (card_id, user_id, question) VALUES ($1, $2, $3) RETURNING *',
    [cardId, userId, question]
  );
  return rows[0];
}

/** Public view: only answered questions, and never who asked. */
export async function listAnsweredQuestions(cardId) {
  const { rows } = await query(
    `SELECT id, question, answer, status, created_at, answered_at
     FROM card_questions
     WHERE card_id = $1 AND is_visible AND status = 'answered'
     ORDER BY created_at DESC LIMIT 100`,
    [cardId]
  );
  return rows;
}

export async function listQuestionsAdmin(options = {}) {
  const page = toPage(options.page);
  const limit = toLimit(options.limit);
  const conditions = ['true'];
  const params = [];

  if (options.questionId || options.productId) {
    const id = options.questionId || options.productId;
    if (!isUuid(id)) return { questions: [], pagination: buildPagination(0, page, limit) };
    params.push(id);
    conditions.push(`${options.questionId ? 'q.id' : 'q.card_id'} = $${params.length}`);
  }
  if (options.status === 'pending' || options.status === 'answered') {
    params.push(options.status);
    conditions.push(`q.status = $${params.length}`);
  }
  if (options.search) {
    params.push(`%${String(options.search).trim()}%`);
    conditions.push(`(q.question ILIKE $${params.length} OR q.answer ILIKE $${params.length})`);
  }
  const where = `WHERE ${conditions.join(' AND ')}`;

  const [list, count] = await Promise.all([
    query(
      `${QUESTION_DETAILS} ${where} ORDER BY q.created_at DESC, q.id
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit]
    ),
    query(`SELECT COUNT(*) AS total FROM card_questions q ${where}`, params)
  ]);

  return { questions: list.rows, pagination: buildPagination(count.rows[0].total, page, limit) };
}

export async function answerQuestion(questionId, { answer, adminUserId }) {
  if (!isUuid(questionId)) return null;
  const { rowCount } = await query(
    `UPDATE card_questions
     SET answer = $2, status = 'answered', answered_by = $3, answered_at = NOW()
     WHERE id = $1`,
    [questionId, answer, adminUserId]
  );
  if (rowCount === 0) return null;
  const { rows } = await query(`${QUESTION_DETAILS} WHERE q.id = $1`, [questionId]);
  return rows[0];
}
