import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';

export const CHART_COLORS = {
  ice: '#93c5fd',
  cobalt: '#60a5fa',
  emerald: '#34d399',
  amber: '#e5a93b',
  rose: '#fb7185',
  slate: '#a1a1aa',
  slateMuted: '#71717a',
} as const;

export const CHART_GRID_STROKE = 'rgba(255, 255, 255, 0.05)';
export const CHART_AXIS_STROKE = 'rgba(255, 255, 255, 0.08)';
export const CHART_TICK_FILL = '#71717a';

export const CHART_TOOLTIP_STYLE: CSSProperties = {
  backgroundColor: '#16181c',
  border: '1px solid rgba(255, 255, 255, 0.14)',
  borderRadius: '8px',
  fontSize: '11px',
  color: '#f4f4f5',
  boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.04)',
  fontFamily: 'var(--font-mono-stack)',
  fontVariantNumeric: 'tabular-nums',
};

export function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'rounded-lg bg-[#16181c] border border-white/[0.05] animate-pulse motion-reduce:animate-none',
        className,
      )}
    />
  );
}

export function SkeletonCard({
  heightClass = 'h-28',
  className,
}: {
  heightClass?: string;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'rounded-xl bg-[#111214] border border-white/[0.08] p-4 flex flex-col justify-between',
        heightClass,
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <SkeletonBlock className="h-3 w-24 rounded" />
        <SkeletonBlock className="h-4 w-12 rounded" />
      </div>
      <SkeletonBlock className="h-7 w-28 rounded" />
      <SkeletonBlock className="h-3 w-36 rounded" />
    </div>
  );
}
