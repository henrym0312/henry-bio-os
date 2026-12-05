import { SkeletonBlock, SkeletonCard } from '@/components/ui/ChartTheme';

export default function GlobalLoading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading view">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-2">
          <SkeletonBlock className="h-6 w-52 rounded" />
          <SkeletonBlock className="h-3.5 w-80 max-w-full rounded" />
        </div>
        <SkeletonBlock className="h-8 w-40 rounded-lg" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <SkeletonCard heightClass="h-32" />
        <SkeletonCard heightClass="h-32" />
        <SkeletonCard heightClass="h-32" />
        <SkeletonCard heightClass="h-32" />
      </div>

      <div className="rounded-xl bg-[#111214] border border-white/[0.08] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <SkeletonBlock className="h-4 w-48 rounded" />
          <SkeletonBlock className="h-4 w-24 rounded" />
        </div>
        <SkeletonBlock className="h-56 w-full rounded-lg" />
      </div>
    </div>
  );
}
