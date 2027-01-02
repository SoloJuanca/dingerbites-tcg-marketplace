import { NextResponse } from 'next/server';
import { quoteDeck } from '../../../../lib/db/decks';
import { getListError } from '../../../../lib/decks/validateDeck';
import { checkRateLimit } from '../../../../lib/rateLimit';
import { getClientIp, jsonError } from '../../../../lib/security';

const CONDITIONS = ['NM', 'LP', 'MP', 'HP', 'DM'];

// POST /api/decks/quote - { game, list, minCondition, saveOnShipping }: offers that cover a deck
export async function POST(request) {
  try {
    if (!checkRateLimit({ routeKey: 'deck-quote', ip: getClientIp(request), limit: 30 }).allowed) {
      return jsonError('Hiciste muchas búsquedas seguidas. Espera un minuto.', 429);
    }
    const body = await request.json().catch(() => null);
    const error = getListError(body?.game, body?.list);
    if (error) return jsonError(error, 400);

    return NextResponse.json(await quoteDeck({
      game: body.game,
      list: body.list,
      minCondition: CONDITIONS.includes(body.minCondition) ? body.minCondition : undefined,
      saveOnShipping: body.saveOnShipping !== false
    }));
  } catch (error) {
    console.error('Error quoting a deck:', error);
    return jsonError('No se pudo revisar el deck', 500);
  }
}
