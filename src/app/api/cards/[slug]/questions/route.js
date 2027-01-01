import { NextResponse, after } from 'next/server';
import { authenticateUser } from '../../../../../lib/auth';
import { getCardBySlug } from '../../../../../lib/db/cards';
import { createQuestion, listAnsweredQuestions } from '../../../../../lib/db/questions';
import { notifyAdmins } from '../../../../../lib/db/notifications';
import { sendNewQuestionAdminNotificationEmail } from '../../../../../lib/emailService';
import { checkRateLimit } from '../../../../../lib/rateLimit';
import { getClientIp } from '../../../../../lib/security';

const MAX_LENGTH = 500;
const fail = (error, status) => NextResponse.json({ error }, { status });

export async function GET(_request, { params }) {
  try {
    const { slug } = await params;
    const card = await getCardBySlug(slug);
    if (!card) return fail('Carta no encontrada', 404);
    return NextResponse.json({ questions: await listAnsweredQuestions(card.id) });
  } catch (error) {
    console.error('Error fetching questions:', error);
    return fail('No se pudieron cargar las preguntas', 500);
  }
}

export async function POST(request, { params }) {
  try {
    const user = await authenticateUser(request);
    if (!user) return fail('Inicia sesión para preguntar', 401);

    const rateLimit = checkRateLimit({
      routeKey: 'cards:question',
      ip: getClientIp(request),
      userId: user.id,
      limit: 5,
      windowMs: 60 * 1000
    });
    if (!rateLimit.allowed) return fail('Demasiadas preguntas. Intenta de nuevo en un minuto.', 429);

    const body = await request.json().catch(() => ({}));
    const text = String(body?.question || '').trim();
    if (!text || text.length > MAX_LENGTH) {
      return fail(`Escribe una pregunta de hasta ${MAX_LENGTH} caracteres`, 400);
    }

    const { slug } = await params;
    const card = await getCardBySlug(slug);
    if (!card || !card.is_active) return fail('Carta no encontrada', 404);

    const question = await createQuestion({ cardId: card.id, userId: user.id, question: text });

    after(async () => {
      try {
        await notifyAdmins({
          type: 'card_question',
          title: 'Nueva pregunta',
          message: `Preguntaron sobre ${card.name}.`,
          link: `/admin/questions?questionId=${question.id}`
        });
        await sendNewQuestionAdminNotificationEmail({
          productName: card.name,
          productSlug: card.slug,
          question: text,
          customerName: `${user.first_name} ${user.last_name}`.trim(),
          questionId: question.id
        });
      } catch (error) {
        console.error('Error notifying a new question:', error);
      }
    });

    return NextResponse.json({ success: true, question }, { status: 201 });
  } catch (error) {
    console.error('Error creating question:', error);
    return fail('No se pudo enviar la pregunta', 500);
  }
}
