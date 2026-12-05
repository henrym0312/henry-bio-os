import { Suspense } from 'react';
import { ArchiveClient } from '@/components/ArchiveClient';
import { SkeletonBlock } from '@/components/ui/ChartTheme';
import { ALL_OURA_ENDPOINTS, type OuraEndpointKey } from '@/lib/oura/types';
import {
  getArchiveHeatmapMatrix,
  queryRawOuraTable,
} from '@/lib/ui/telemetry-queries';

export const dynamic = 'force-dynamic';

function ArchiveFallback() {
  return (
    <div className="space-y-6" aria-busy="true">
      <SkeletonBlock className="h-14 w-80 max-w-full rounded-lg" />
      <SkeletonBlock className="h-44 w-full rounded-xl" />
      <SkeletonBlock className="h-96 w-full rounded-xl" />
    </div>
  );
}

export default async function ArchivePage({
  searchParams,
}: {
  searchParams: Promise<{ table?: string }>;
}) {
  const params = await searchParams;
  const requestedTable = params.table as OuraEndpointKey | undefined;
  const validTable: OuraEndpointKey =
    requestedTable && ALL_OURA_ENDPOINTS.includes(requestedTable)
      ? requestedTable
      : 'sleep';

  const [heatmapMatrix, initialRepo] = await Promise.all([
    getArchiveHeatmapMatrix(),
    queryRawOuraTable(validTable, '', 1, 25).catch(() => ({ rows: [], total: 0 })),
  ]);

  return (
    <Suspense fallback={<ArchiveFallback />}>
      <ArchiveClient
        heatmapMatrix={heatmapMatrix}
        initialTable={validTable}
        initialRecords={initialRepo.rows}
        initialTotal={initialRepo.total}
      />
    </Suspense>
  );
}
