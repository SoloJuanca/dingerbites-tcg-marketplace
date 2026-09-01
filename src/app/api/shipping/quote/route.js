import { NextResponse } from 'next/server';
import { quoteShipment, defaultTcgPackage } from '../../../../lib/envia';

export async function POST(request) {
  try {
    const { origin, destination, sealed } = await request.json();
    if (!origin || !destination) {
      return NextResponse.json({ error: 'Origen y destino requeridos' }, { status: 400 });
    }
    const quote = await quoteShipment({
      origin,
      destination,
      packages: defaultTcgPackage({ sealed: sealed === true })
    });
    return NextResponse.json(quote);
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
