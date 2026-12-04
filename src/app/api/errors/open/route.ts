import { NextRequest, NextResponse } from 'next/server';
import { verifyHubAuth } from '@/lib/env';
import { type ErrorStatus, listSystemErrors } from '@/lib/hub/error-logger';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = verifyHubAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const statusParam = req.nextUrl.searchParams.get('status');
  const status: ErrorStatus | 'all' =
    statusParam === 'resolved' || statusParam === 'ignored' || statusParam === 'all'
      ? statusParam
      : 'open';

  try {
    const errors = await listSystemErrors(status, 200);
    return NextResponse.json({
      ok: true,
      status,
      count: errors.length,
      errors,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch errors';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
