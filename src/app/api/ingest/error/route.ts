import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyHubAuth } from '@/lib/env';
import { buildAntigravityPrompt, recordSystemError } from '@/lib/hub/error-logger';

export const dynamic = 'force-dynamic';

const ingestErrorSchema = z.object({
  platform: z.string().trim().min(1).max(64),
  source: z.string().trim().min(1).max(128),
  severity: z.string().trim().max(24).optional(),
  message: z.string().trim().min(1).max(8000),
  stackTrace: z.string().max(32000).nullish(),
  stack: z.string().max(32000).nullish(),
  context: z.record(z.unknown()).nullish(),
  contextJson: z.record(z.unknown()).nullish(),
  fingerprint: z.string().trim().max(128).nullish(),
});

export async function POST(req: Request) {
  const auth = verifyHubAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const parsed = ingestErrorSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid error payload' },
      { status: 400 },
    );
  }

  try {
    const { row, notified } = await recordSystemError({
      platform: parsed.data.platform,
      source: parsed.data.source,
      severity: parsed.data.severity,
      message: parsed.data.message,
      stackTrace: parsed.data.stackTrace ?? parsed.data.stack ?? null,
      context: parsed.data.context ?? parsed.data.contextJson ?? null,
      fingerprint: parsed.data.fingerprint ?? null,
    });

    return NextResponse.json({
      ok: true,
      id: row.id,
      fingerprint: row.fingerprint,
      status: row.status,
      occurrenceCount: row.occurrenceCount,
      notified,
      antigravityPrompt: buildAntigravityPrompt(row),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to record system error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
