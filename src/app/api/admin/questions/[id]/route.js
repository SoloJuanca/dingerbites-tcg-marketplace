import { NextResponse, after } from 'next/server';
import { authenticateAdmin } from '../../../../../lib/auth';
import { answerQuestion } from '../../../../../lib/db/questions';
import { createNotification } from '../../../../../lib/db/notifications';
import { sendQuestionAnsweredUserEmail } from '../../../../../lib/emailService';

// PATCH /api/admin/questions/[id] - { answer }
export async function PATCH(request, { params }) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const answer = String(body?.answer || '').trim();
    if (!answer) return NextResponse.json({ error: 'La respuesta es requerida' }, { status: 400 });

    const { id } = await params;
    const question = await answerQuestion(id, { answer, adminUserId: admin.id });
    if (!question) return NextResponse.json({ error: 'Pregunta no encontrada' }, { status: 404 });

    after(async () => {
      try {
        await createNotification({
          userId: question.user_id,
          type: 'product_question_answered',
          title: 'Tu pregunta fue respondida',
          message: `Ya respondimos tu pregunta sobre ${question.product_name}.`,
          link: `/cards/${question.product_slug}`,
          metadata: { question_id: question.id, card_id: question.card_id }
        });
        await sendQuestionAnsweredUserEmail({
          email: question.user_email,
          customerName: question.user_name,
          productName: question.product_name,
          productSlug: question.product_slug,
          question: question.question,
          answer
        });
      } catch (error) {
        console.error('Error notifying an answered question:', error);
      }
    });

    return NextResponse.json({ success: true, question, message: 'Pregunta respondida correctamente' });
  } catch (error) {
    console.error('Error answering question:', error);
    return NextResponse.json({ error: 'Error al responder pregunta' }, { status: 500 });
  }
}
