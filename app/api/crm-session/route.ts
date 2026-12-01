import { NextResponse } from 'next/server';
import { verifyServerCrmAccess, getCrmErrorResponse } from '@/src/lib/serverCrmAccess';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

export async function POST(request: Request) {
  try {
    const actor = await verifyServerCrmAccess(request, ['center_manager', 'super_admin']);
    return NextResponse.json({ ok: true, profile: {
      uid: actor.uid, role: actor.role, centerId: actor.centerId,
      name: actor.name, canReadFinances: actor.canReadFinances,
    } }, { headers });
  } catch (error) {
    const resolved = getCrmErrorResponse(error);
    return NextResponse.json({ ok: false, error: resolved.status >= 500
      ? 'La vérification de votre accès est momentanément indisponible. Réessayez.' : resolved.message },
      { status: resolved.status >= 500 ? 503 : resolved.status, headers });
  }
}
