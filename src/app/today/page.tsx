import { Suspense } from 'react';
import { TodayBriefingClient } from '@/components/today/TodayBriefingClient';
import { SkeletonBlock, SkeletonCard } from '@/components/ui/ChartTheme';
import { getHubSnapshot } from '@/lib/hub/snapshot';

export const dynamic = 'force-dynamic';

function TodayFallback() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <SkeletonBlock className="h-6 w-52 rounded" />
          <SkeletonBlock className="h-3.5 w-64 rounded" />
        </div>
        <SkeletonBlock className="h-9 w-72 rounded-lg" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <SkeletonCard heightClass="h-28" />
        <SkeletonCard heightClass="h-28" />
        <SkeletonCard heightClass="h-28" />
        <SkeletonCard heightClass="h-28" />
      </div>
      <SkeletonBlock className="h-64 w-full rounded-xl" />
    </div>
  );
}

export default async function TodayPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const [params, snapshot] = await Promise.all([searchParams, getHubSnapshot()]);
  const requested = params.view?.toLowerCase();

  const hour = parseInt(snapshot.londonTime.slice(0, 2), 10);
  const autoView =
    hour < 12 ? 'morning' : hour >= 19 ? 'evening' : 'all';

  const initialView =
    requested === 'morning' || requested === 'email' || requested === 'evening' || requested === 'all'
      ? requested
      : autoView;

  return (
    <Suspense fallback={<TodayFallback />}>
      <TodayBriefingClient snapshot={snapshot} initialView={initialView} />
    </Suspense>
  );
}
