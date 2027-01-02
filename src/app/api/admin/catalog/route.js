import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../lib/auth';
import { runCatalogSync } from '../../../../lib/catalogSync';
import { getCatalogStatus, setGameEnabled } from '../../../../lib/db/catalog';
import { jsonError } from '../../../../lib/security';

export const maxDuration = 120;

export async function GET(request) {
  try {
    if (!(await authenticateAdmin(request))) return jsonError('No autorizado', 401);
    return NextResponse.json(await getCatalogStatus());
  } catch (error) {
    console.error('Error reading the catalog status:', error);
    return jsonError('No se pudo cargar el catálogo', 500);
  }
}

// PATCH { category_id, is_enabled }
export async function PATCH(request) {
  try {
    if (!(await authenticateAdmin(request))) return jsonError('No autorizado', 401);
    const { category_id, is_enabled } = await request.json().catch(() => ({}));
    if (!Number.isSafeInteger(category_id) || typeof is_enabled !== 'boolean') return jsonError('Datos inválidos', 400);
    if (!(await setGameEnabled(category_id, is_enabled))) return jsonError('Juego no encontrado', 404);
    return NextResponse.json(await getCatalogStatus());
  } catch (error) {
    console.error('Error changing a game:', error);
    return jsonError('No se pudo guardar el cambio', 500);
  }
}

// POST runs the sync for a few seconds. The page repeats it until is_finished.
export async function POST(request) {
  try {
    if (!(await authenticateAdmin(request))) return jsonError('No autorizado', 401);
    const result = await runCatalogSync({ budgetMs: 15000 });
    return NextResponse.json({ result, status: await getCatalogStatus() });
  } catch (error) {
    console.error('Catalog sync failed:', error);
    return error.name === 'TcgcsvError'
      ? jsonError('La fuente de precios no respondió. Intenta de nuevo más tarde.', 502)
      : jsonError('No se pudo actualizar el catálogo', 500);
  }
}
