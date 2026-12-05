import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function SectionHeader({
  as = 'h2',
  title,
  subtitle,
  icon,
  meta,
  actions,
  id,
  className,
}: {
  as?: 'h1' | 'h2' | 'h3';
  title: string;
  subtitle?: ReactNode;
  icon?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  id?: string;
  className?: string;
}) {
  const Heading = as;
  const headingClasses =
    as === 'h1'
      ? 'text-lg sm:text-xl font-semibold tracking-tight text-[#f4f4f5] text-balance'
      : as === 'h2'
        ? 'text-sm font-semibold tracking-tight text-[#f4f4f5] text-balance'
        : 'text-xs font-semibold uppercase tracking-wider text-[#a1a1aa] text-balance';

  return (
    <div
      id={id}
      className={cn(
        'flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 scroll-mt-20',
        className,
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          {icon ? <span className="shrink-0">{icon}</span> : null}
          <Heading className={headingClasses}>{title}</Heading>
          {meta ? <span className="shrink-0">{meta}</span> : null}
        </div>
        {subtitle ? (
          <p className="text-xs text-[#a1a1aa] mt-1 leading-relaxed text-pretty">
            {subtitle}
          </p>
        ) : null}
      </div>

      {actions ? (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      ) : null}
    </div>
  );
}
