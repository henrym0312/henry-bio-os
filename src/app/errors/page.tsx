import { ErrorsClient, type SerializedSystemError } from '@/components/errors/ErrorsClient';
import { listSystemErrors } from '@/lib/hub/error-logger';

export const dynamic = 'force-dynamic';

export default async function ErrorsPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; status?: string }>;
}) {
  const [rows, resolvedParams] = await Promise.all([
    listSystemErrors('all', 200),
    searchParams,
  ]);

  const serialized: SerializedSystemError[] = rows.map((row) => ({
    id: row.id,
    fingerprint: row.fingerprint,
    platform: row.platform,
    source: row.source,
    severity: row.severity,
    message: row.message,
    stackTrace: row.stackTrace,
    contextJson: row.contextJson,
    status: row.status as 'open' | 'resolved' | 'ignored',
    occurrenceCount: row.occurrenceCount,
    firstSeenAt: row.firstSeenAt.toISOString(),
    lastSeenAt: row.lastSeenAt.toISOString(),
    lastNotifiedAt: row.lastNotifiedAt ? row.lastNotifiedAt.toISOString() : null,
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    antigravityPrompt: row.antigravityPrompt,
  }));

  const highlightId = resolvedParams.id ? Number.parseInt(resolvedParams.id, 10) : null;

  return (
    <ErrorsClient
      initialErrors={serialized}
      initialHighlightId={Number.isFinite(highlightId) ? highlightId : null}
    />
  );
}
