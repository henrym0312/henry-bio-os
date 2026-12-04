import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyHubAuth } from '@/lib/env';
import { updateSystemErrorStatus } from '@/lib/hub/error-logger';

export const dynamic = 'force-dynamic';

const patchSchema = z.object({
  status: z.enum(['open', 'resolved', 'ignored']),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = verifyHubAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id: rawId } = await context.params;
  const id = Number.parseInt(rawId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: 'Invalid error id' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid status value' }, { status: 400 });
  }

  try {
    const updated = await updateSystemErrorStatus(id, parsed.data.status);
    if (!updated) {
      return NextResponse.json({ error: 'Error record not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, error: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to update error status';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
