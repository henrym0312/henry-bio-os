import { Suspense } from 'react';
import { ScreenTimeClient } from '@/components/screen/ScreenTimeClient';
import { SkeletonBlock, SkeletonCard } from '@/components/ui/ChartTheme';

export const dynamic = 'force-dynamic';

function ScreenFallback() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <SkeletonBlock className="h-6 w-64 rounded" />
          <SkeletonBlock className="h-3.5 w-80 max-w-full rounded" />
        </div>
        <SkeletonBlock className="h-8 w-52 rounded-lg" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <SkeletonCard heightClass="h-24" />
        <SkeletonCard heightClass="h-24" />
        <SkeletonCard heightClass="h-24" />
        <SkeletonCard heightClass="h-24" />
        <SkeletonCard heightClass="h-24" className="col-span-2 lg:col-span-1" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <SkeletonBlock className="h-80 w-full rounded-xl" />
        <SkeletonBlock className="h-80 w-full rounded-xl" />
      </div>
    </div>
  );
}

export default function ScreenPage() {
  return (
    <Suspense fallback={<ScreenFallback />}>
      <ScreenTimeClient />
    </Suspense>
  );
}
