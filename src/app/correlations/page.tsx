import { Suspense } from 'react';
import { CorrelationsClient } from '@/components/CorrelationsClient';
import { SkeletonBlock, SkeletonCard } from '@/components/ui/ChartTheme';
import {
  getCorrelationsData,
  type CorrelationLag,
  type CorrelationWindow,
} from '@/lib/analytics/stats';

export const dynamic = 'force-dynamic';

function CorrelationsFallback() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="space-y-2">
        <SkeletonBlock className="h-6 w-64 rounded" />
        <SkeletonBlock className="h-3.5 w-96 max-w-full rounded" />
      </div>
      <SkeletonBlock className="h-24 w-full rounded-xl" />
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <SkeletonCard heightClass="h-20" />
        <SkeletonCard heightClass="h-20" />
        <SkeletonCard heightClass="h-20" />
        <SkeletonCard heightClass="h-20" />
        <SkeletonCard heightClass="h-20" />
      </div>
      <SkeletonBlock className="h-96 w-full rounded-xl" />
    </div>
  );
}

export default async function CorrelationsPage({
  searchParams,
}: {
  searchParams: Promise<{
    x?: string;
    y?: string;
    window?: string;
    lag?: string;
  }>;
}) {
  const params = await searchParams;
  const validWindow: CorrelationWindow =
    params.window === '30d' ||
    params.window === '90d' ||
    params.window === '365d' ||
    params.window === 'all'
      ? params.window
      : '90d';
  const parsedLag = params.lag ? Number.parseInt(params.lag, 10) : 0;
  const validLag: CorrelationLag =
    parsedLag === 1 || parsedLag === 2 ? parsedLag : 0;

  const initialData = await getCorrelationsData({
    x: params.x || 'bedtime_serum_ng_ml',
    y: params.y || 'sleep.deep_sleep_duration',
    window: validWindow,
    lag: validLag,
    includePresets: true,
  });

  return (
    <Suspense fallback={<CorrelationsFallback />}>
      <CorrelationsClient initialData={initialData} />
    </Suspense>
  );
}
