import { Suspense } from 'react';
import { InsightsDashboard } from '@/components/insights/InsightsDashboard';
import { SkeletonBlock, SkeletonCard } from '@/components/ui/ChartTheme';
import { getInsightsData } from '@/lib/analytics/insights';

export const dynamic = 'force-dynamic';

function InsightsFallback() {
  return (
    <div className="space-y-5" aria-busy="true">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="space-y-2">
          <SkeletonBlock className="h-6 w-56 rounded" />
          <SkeletonBlock className="h-3.5 w-80 max-w-full rounded" />
        </div>
        <SkeletonBlock className="h-8 w-44 rounded-lg" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <SkeletonCard heightClass="h-16" />
        <SkeletonCard heightClass="h-16" />
        <SkeletonCard heightClass="h-16" />
        <SkeletonCard heightClass="h-16" />
        <SkeletonCard heightClass="h-16" />
        <SkeletonCard heightClass="h-16" />
      </div>
      <SkeletonBlock className="h-72 w-full rounded-xl" />
    </div>
  );
}

export default async function InsightsPage() {
  const initialData = await getInsightsData();
  return (
    <Suspense fallback={<InsightsFallback />}>
      <InsightsDashboard initialData={initialData} />
    </Suspense>
  );
}
