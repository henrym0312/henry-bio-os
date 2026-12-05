import { NextResponse } from 'next/server';
import { getPersonalExtremes } from '@/lib/analytics/personal-extremes';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const data = await getPersonalExtremes();
    return NextResponse.json(data);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to load all-time personal extremes';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
