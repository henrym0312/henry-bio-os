import { Suspense } from 'react';
import { ErrorsClient, type SerializedSystemError } from '@/components/errors/ErrorsClient';
import { SkeletonBlock } from '@/components/ui/ChartTheme';
import { listSystemErrors } from '@/lib/hub/error-logger';

export const dynamic = 'force-dynamic';

function ErrorsFallback() {
  return (
    <div className="space-y-6" aria-busy="true">
      <SkeletonBlock className="h-16 w-full rounded-xl" />
      <SkeletonBlock className="h-28 w-full rounded-xl" />
      <SkeletonBlock className="h-28 w-full rounded-xl" />
    </div>
  );
}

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
  const rawStatus = resolvedParams.status?.toLowerCase();
  const initialFilter =
    rawStatus === 'open' ||
    rawStatus === 'resolved' ||
    rawStatus === 'ignored' ||
    rawStatus === 'all'
      ? rawStatus
      : 'open';

  return (
    <Suspense fallback={<ErrorsFallback />}>
      <ErrorsClient
        initialErrors={serialized}
        initialHighlightId={Number.isFinite(highlightId) ? highlightId : null}
        initialFilter={initialFilter}
      />
    </Suspense>
  );
}
