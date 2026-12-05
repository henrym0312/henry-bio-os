'use client';

import { Fragment, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, ChevronRight, FileText, Loader2 } from 'lucide-react';
import { triggerDiagnosticBriefingAction } from '@/app/actions';
import { EmptyState } from '@/components/ui/DataState';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Surface } from '@/components/ui/Surface';

export interface BriefingRow {
  id: number;
  periodStart: string;
  periodEnd: string;
  summaryMarkdown: string;
  metricsSnapshot: Record<string, unknown>;
  createdAt: string;
}

function cleanBriefingText(input: string): string {
  return input
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\mathrm\{([^}]*)\}/g, '$1')
    .replace(/\\Delta/g, 'Delta')
    .replace(/\\circ/g, ' deg')
    .replace(/\\times/g, '×')
    .replace(/\\le/g, '≤')
    .replace(/\\ge/g, '≥')
    .replace(/\\pm/g, '±')
    .replace(/\\rightarrow/g, '→')
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/\$/g, '');
}

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[#f4f4f5]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          translate="no"
          className="px-1.5 py-0.5 rounded bg-[#16181c] border border-white/[0.08] font-mono text-[11px] text-[#93c5fd]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function MarkdownDisplay({ markdown }: { markdown: string }) {
  const lines = cleanBriefingText(markdown).split('\n');
  return (
    <div className="space-y-2 text-[13px] leading-relaxed text-[#a1a1aa]">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) {
          return <div key={idx} className="h-1" />;
        }
        if (line.startsWith('### ')) {
          return (
            <h5
              key={idx}
              className="text-xs font-semibold uppercase tracking-wider text-[#93c5fd] pt-2"
            >
              {renderInlineMarkdown(line.slice(4))}
            </h5>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h4
              key={idx}
              className="text-sm font-semibold text-[#f4f4f5] pt-3 pb-1.5 border-b border-white/[0.08]"
            >
              {renderInlineMarkdown(line.slice(3))}
            </h4>
          );
        }
        if (line.startsWith('# ')) {
          return (
            <h3 key={idx} className="text-base font-semibold text-[#f4f4f5] pt-2">
              {renderInlineMarkdown(line.slice(2))}
            </h3>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={idx} className="flex items-start gap-2.5 pl-1">
              <span
                aria-hidden="true"
                className="mt-2 w-1.5 h-1.5 rounded-full bg-[#93c5fd] shrink-0"
              />
              <span>{renderInlineMarkdown(line.slice(2))}</span>
            </div>
          );
        }
        if (/^\d+\.\s/.test(line)) {
          const match = /^(\d+)\.\s+(.*)$/.exec(line);
          if (match) {
            return (
              <div key={idx} className="flex items-start gap-2 pl-1">
                <span className="font-mono tabular-nums text-xs text-[#93c5fd] shrink-0 mt-0.5">
                  {match[1]}.
                </span>
                <span>{renderInlineMarkdown(match[2])}</span>
              </div>
            );
          }
        }
        return <p key={idx}>{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}

export function BriefingsClient({
  initialBriefings,
}: {
  initialBriefings: BriefingRow[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [openSnapshots, setOpenSnapshots] = useState<Record<number, boolean>>({});

  const handleGenerate = () => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await triggerDiagnosticBriefingAction();
      if (!res.ok) {
        setErrorMsg(res.error);
      } else {
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        as="h1"
        title="AI Diagnostic Briefings"
        subtitle="Objective 7-day vs. 30-day physiological telemetry audits, Z-score strain alerts, and protocol recommendations."
        actions={
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isPending}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#93c5fd] text-[#09090b] text-xs font-semibold hover:bg-[#bfdbfe] disabled:opacity-60 transition-colors duration-150 cursor-pointer"
          >
            {isPending ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.75} aria-hidden="true" />
                <span>Analysing Telemetry…</span>
              </>
            ) : (
              <>
                <FileText className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Generate Diagnostic Briefing</span>
              </>
            )}
          </button>
        }
      />

      <div aria-live="polite">
        {errorMsg && (
          <Surface variant="rose" padding="sm" className="text-xs text-rose-300">
            {errorMsg}
          </Surface>
        )}
      </div>

      {initialBriefings.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />}
          title="No Diagnostic Briefings Generated Yet"
          description="Select “Generate Diagnostic Briefing” above once biometric data is synced to receive an objective clinical protocol review."
        />
      ) : (
        <div className="space-y-4">
          {initialBriefings.map((b, idx) => {
            const snapshotOpen = Boolean(openSnapshots[b.id]);
            const snap = b.metricsSnapshot as {
              anomalyReport?: { strainAlert?: boolean; adverseCount?: number };
              baselineComparison?: Array<{
                key: string;
                label: string;
                unit: string;
                mean7d: number | null;
                mean30d: number | null;
                delta7dVs30d: number | null;
              }>;
            };

            return (
              <Surface
                key={b.id}
                variant={idx === 0 ? 'ice' : 'primary'}
                padding="md"
                className="space-y-4"
              >
                <article>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <StatusBadge tone="ice" showIcon={false}>
                        #{b.id}
                      </StatusBadge>
                      <h2 className="text-sm font-semibold text-[#f4f4f5] font-mono tabular-nums">
                        {b.periodStart} → {b.periodEnd}
                      </h2>
                      {snap?.anomalyReport?.strainAlert && (
                        <StatusBadge tone="rose">Strain Alert Active</StatusBadge>
                      )}
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[#71717a]">
                      Generated {b.createdAt.slice(0, 16).replace('T', ' ')} UTC
                    </span>
                  </div>

                  <div className="pt-4">
                    <MarkdownDisplay markdown={b.summaryMarkdown} />
                  </div>

                  <div className="pt-3 mt-4 border-t border-white/[0.08]">
                    <button
                      type="button"
                      aria-expanded={snapshotOpen}
                      aria-controls={`briefing-snapshot-${b.id}`}
                      onClick={() =>
                        setOpenSnapshots((prev) => ({
                          ...prev,
                          [b.id]: !prev[b.id],
                        }))
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-mono text-[#a1a1aa] hover:text-[#f4f4f5] transition-colors duration-150 cursor-pointer"
                    >
                      {snapshotOpen ? (
                        <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                      )}
                      <span>Inspect 7d vs. 30d Telemetry Snapshot</span>
                    </button>

                    {snapshotOpen && Array.isArray(snap?.baselineComparison) && (
                      <div
                        id={`briefing-snapshot-${b.id}`}
                        className="mt-3 overflow-x-auto rounded-lg border border-white/[0.08] bg-[#0d0e10]"
                      >
                        <table className="w-full text-left text-[11px] font-mono tabular-nums">
                          <thead>
                            <tr className="border-b border-white/[0.08] text-[#71717a] uppercase tracking-wider">
                              <th className="py-2 px-3 font-medium">Metric</th>
                              <th className="py-2 px-3 font-medium">7d Mean</th>
                              <th className="py-2 px-3 font-medium">30d Baseline</th>
                              <th className="py-2 px-3 font-medium">Delta</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.06]">
                            {snap.baselineComparison.map((row) => (
                              <tr key={row.key} className="hover:bg-[#16181c]">
                                <td className="py-2 px-3 text-[#f4f4f5] font-sans font-medium">
                                  {row.label}
                                </td>
                                <td className="py-2 px-3 text-[#f4f4f5]">
                                  {row.mean7d !== null ? `${row.mean7d} ${row.unit}` : '—'}
                                </td>
                                <td className="py-2 px-3 text-[#a1a1aa]">
                                  {row.mean30d !== null ? `${row.mean30d} ${row.unit}` : '—'}
                                </td>
                                <td className="py-2 px-3 text-[#93c5fd]">
                                  {row.delta7dVs30d !== null
                                    ? `${row.delta7dVs30d >= 0 ? '+' : '−'}${Math.abs(row.delta7dVs30d)}`
                                    : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </article>
              </Surface>
            );
          })}
        </div>
      )}
    </div>
  );
}
