import type { ReactNode } from 'react';
import { AlertTriangle, Database } from 'lucide-react';
import { Surface } from './Surface';
import { cn } from '@/lib/utils';

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <Surface
      variant="primary"
      padding="lg"
      className={cn('text-center flex flex-col items-center justify-center', className)}
    >
      <div className="w-9 h-9 rounded-lg bg-[#16181c] border border-white/[0.08] flex items-center justify-center text-[#93c5fd] mb-3">
        {icon ?? <Database className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />}
      </div>
      <h2 className="text-sm font-semibold text-[#f4f4f5] text-balance">{title}</h2>
      <p className="text-xs text-[#a1a1aa] mt-1 max-w-md leading-relaxed text-pretty">
        {description}
      </p>
      {action ? <div className="mt-4">{action}</div> : null}
    </Surface>
  );
}

export function RouteErrorFallback({
  title,
  message,
  onReset,
}: {
  title: string;
  message: string;
  onReset?: () => void;
}) {
  return (
    <Surface variant="rose" padding="lg" className="max-w-xl mx-auto mt-8">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-rose-300 shrink-0 mt-0.5" strokeWidth={1.5} aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-2">
          <h1 className="text-sm font-semibold text-[#f4f4f5] text-balance">{title}</h1>
          <p className="text-xs text-[#a1a1aa] leading-relaxed">{message}</p>
          {onReset ? (
            <button
              type="button"
              onClick={onReset}
              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16181c] border border-white/[0.12] text-xs font-medium text-[#f4f4f5] hover:bg-[#1c1f24] hover:border-white/[0.2] transition-colors duration-150 cursor-pointer"
            >
              Retry View
            </button>
          ) : null}
        </div>
      </div>
    </Surface>
  );
}
