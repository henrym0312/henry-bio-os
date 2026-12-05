import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type SurfaceVariant = 'primary' | 'nested' | 'inset' | 'emerald' | 'amber' | 'rose' | 'ice';
export type SurfacePadding = 'none' | 'xs' | 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<SurfaceVariant, string> = {
  primary:
    'rounded-xl bg-[#111214] border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]',
  nested:
    'rounded-lg bg-[#16181c] border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]',
  inset:
    'rounded-lg bg-[#0d0e10] border border-white/[0.07]',
  emerald:
    'rounded-xl bg-[#111214] border border-emerald-400/25 shadow-[inset_0_1px_0_rgba(52,211,153,0.08)]',
  amber:
    'rounded-xl bg-[#111214] border border-amber-400/30 shadow-[inset_0_1px_0_rgba(229,169,59,0.08)]',
  rose:
    'rounded-xl bg-[#111214] border border-rose-400/30 shadow-[inset_0_1px_0_rgba(251,113,133,0.08)]',
  ice:
    'rounded-xl bg-[#111214] border border-sky-300/25 shadow-[inset_0_1px_0_rgba(147,197,253,0.08)]',
};

const PADDING_CLASSES: Record<SurfacePadding, string> = {
  none: '',
  xs: 'p-2.5',
  sm: 'p-3.5',
  md: 'p-4 sm:p-5',
  lg: 'p-5 sm:p-6',
};

export function Surface({
  children,
  variant = 'primary',
  padding = 'md',
  interactive = false,
  className,
  id,
}: {
  children: ReactNode;
  variant?: SurfaceVariant;
  padding?: SurfacePadding;
  interactive?: boolean;
  className?: string;
  id?: string;
}) {
  return (
    <div
      id={id}
      className={cn(
        VARIANT_CLASSES[variant],
        PADDING_CLASSES[padding],
        interactive &&
          'transition-[background-color,border-color] duration-150 hover:bg-[#1c1f24] hover:border-white/[0.14]',
        className,
      )}
    >
      {children}
    </div>
  );
}
