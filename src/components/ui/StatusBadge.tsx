import type { ReactNode } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  CircleDot,
  Info,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export type StatusTone = 'neutral' | 'emerald' | 'amber' | 'rose' | 'ice';

const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'bg-[#16181c] text-[#a1a1aa] border-white/[0.08]',
  emerald: 'bg-emerald-400/10 text-emerald-300 border-emerald-400/25',
  amber: 'bg-amber-400/10 text-amber-300 border-amber-400/25',
  rose: 'bg-rose-400/10 text-rose-300 border-rose-400/25',
  ice: 'bg-sky-300/10 text-sky-300 border-sky-300/25',
};

function DefaultToneIcon({ tone }: { tone: StatusTone }) {
  const cls = 'w-3 h-3 shrink-0';
  switch (tone) {
    case 'emerald':
      return <CheckCircle2 className={cls} strokeWidth={1.5} aria-hidden="true" />;
    case 'amber':
      return <AlertTriangle className={cls} strokeWidth={1.5} aria-hidden="true" />;
    case 'rose':
      return <AlertOctagon className={cls} strokeWidth={1.5} aria-hidden="true" />;
    case 'ice':
      return <Info className={cls} strokeWidth={1.5} aria-hidden="true" />;
    default:
      return <CircleDot className={cls} strokeWidth={1.5} aria-hidden="true" />;
  }
}

export function StatusBadge({
  tone = 'neutral',
  children,
  icon,
  showIcon = true,
  mono = true,
  className,
}: {
  tone?: StatusTone;
  children: ReactNode;
  icon?: ReactNode;
  showIcon?: boolean;
  mono?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap',
        mono && 'font-mono tabular-nums',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {showIcon ? (icon ?? <DefaultToneIcon tone={tone} />) : null}
      <span>{children}</span>
    </span>
  );
}
