import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Surface, type SurfaceVariant } from './Surface';

export function MetricTile({
  label,
  value,
  unit,
  valueClassName,
  metaLeft,
  metaRight,
  badge,
  icon,
  variant = 'primary',
  interactive = false,
  className,
  children,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  valueClassName?: string;
  metaLeft?: ReactNode;
  metaRight?: ReactNode;
  badge?: ReactNode;
  icon?: ReactNode;
  variant?: SurfaceVariant;
  interactive?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Surface
      variant={variant}
      padding="sm"
      interactive={interactive}
      className={cn('flex flex-col justify-between min-w-0', className)}
    >
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#a1a1aa] truncate">
          {icon}
          <span className="truncate">{label}</span>
        </span>
        {badge ? (
          <div className="shrink-0">{badge}</div>
        ) : null}
      </div>

      <div className="mt-2.5 flex items-baseline gap-1.5 min-w-0">
        <span
          className={cn(
            'text-2xl sm:text-[28px] font-semibold tracking-tight tabular-nums leading-none text-[#f4f4f5]',
            valueClassName,
          )}
        >
          {value}
        </span>
        {unit ? (
          <span className="text-xs font-mono text-[#71717a] shrink-0">{unit}</span>
        ) : null}
      </div>

      {children}

      {(metaLeft || metaRight) && (
        <div className="mt-3 pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2 text-xs min-w-0">
          <span className="text-[#71717a] truncate">{metaLeft}</span>
          <span className="font-mono tabular-nums text-[#a1a1aa] shrink-0">
            {metaRight}
          </span>
        </div>
      )}
    </Surface>
  );
}
