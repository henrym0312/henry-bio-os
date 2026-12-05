'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Battery,
  BatteryCharging,
  Calendar,
  CheckCircle2,
  CloudRain,
  CreditCard,
  ExternalLink,
  Inbox,
  Laptop,
  Layers,
  ListTodo,
  Moon,
  Pill,
  Smartphone,
  Sun,
  Wallet,
} from 'lucide-react';
import { MetricTile } from '@/components/ui/MetricTile';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Surface } from '@/components/ui/Surface';
import type { HubSnapshot } from '@/lib/hub/snapshot';
import { cn } from '@/lib/utils';

type BriefView = 'morning' | 'email' | 'evening' | 'all';

const gbpFormatter = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatGbp(amount: number): string {
  return gbpFormatter.format(amount);
}

function formatHoursMins(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function scoreColor(score: number | null): string {
  if (score === null) return 'text-[#71717a]';
  if (score >= 85) return 'text-emerald-300';
  if (score >= 70) return 'text-[#93c5fd]';
  if (score >= 55) return 'text-amber-300';
  return 'text-rose-300';
}

const VIEW_TABS = [
  { id: 'morning', label: 'Morning', icon: Sun },
  { id: 'evening', label: 'Evening', icon: Moon },
  { id: 'email', label: 'Email Brief', icon: Inbox },
  { id: 'all', label: 'Full Hub', icon: Layers },
] as const;

export function TodayBriefingClient({
  snapshot,
  initialView,
}: {
  snapshot: HubSnapshot;
  initialView: BriefView;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [view, setView] = useState<BriefView>(initialView);

  // Keep local state in sync when URL query param changes externally (e.g. browser back/forward)
  useEffect(() => {
    const paramView = searchParams.get('view')?.toLowerCase();
    if (
      paramView === 'morning' ||
      paramView === 'email' ||
      paramView === 'evening' ||
      paramView === 'all'
    ) {
      setView(paramView);
    }
  }, [searchParams]);

  const handleViewChange = (nextView: BriefView) => {
    setView(nextView);
    const params = new URLSearchParams(searchParams.toString());
    params.set('view', nextView);
    router.replace(`/today?${params.toString()}`, { scroll: false });
  };

  const showMorning = view === 'morning' || view === 'all';
  const showEmail = view === 'email' || view === 'morning' || view === 'all';
  const showEvening = view === 'evening' || view === 'all';

  const tomorrowDate = new Date(`${snapshot.londonDay}T12:00:00Z`);
  tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
  const tomorrowDay = tomorrowDate.toISOString().slice(0, 10);

  const calendarEvents =
    view === 'evening'
      ? snapshot.calendar.events.filter((e) => e.start?.slice(0, 10) === tomorrowDay)
      : view === 'morning'
        ? snapshot.calendar.events.filter((e) => e.start?.slice(0, 10) === snapshot.londonDay)
        : snapshot.calendar.events.filter((e) => (e.start?.slice(0, 10) ?? '') >= snapshot.londonDay);

  const dateFormatted = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${snapshot.londonDay}T12:00:00Z`));

  const urgentEmails = snapshot.emailBrief?.urgent ?? [];
  const worthKnowing = snapshot.emailBrief?.worth_knowing ?? [];
  const topReminders = snapshot.reminders.items.slice(0, 12);
  const batteryList = Object.entries(snapshot.batteries);

  return (
    <div className="space-y-6">
      {/* Executive Masthead & URL-Synced Mode Switcher */}
      <SectionHeader
        as="h1"
        title="Daily Executive Briefing"
        subtitle={
          <span className="font-mono tabular-nums">
            {dateFormatted} · Updated {snapshot.londonTime} UK
          </span>
        }
        actions={
          <div
            role="tablist"
            aria-label="Daily briefing view"
            className="inline-flex rounded-lg bg-[#111214] border border-white/[0.08] p-1 gap-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
          >
            {VIEW_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = view === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => handleViewChange(tab.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-[background-color,color,border-color] duration-150 cursor-pointer whitespace-nowrap border',
                    active
                      ? 'bg-[#93c5fd] text-[#09090b] border-[#93c5fd]'
                      : 'text-[#a1a1aa] border-transparent hover:text-[#f4f4f5] hover:bg-[#16181c]',
                  )}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        }
      />

      {/* Active Physiological Alerts */}
      {snapshot.alerts.length > 0 && (
        <Surface variant="amber" padding="sm" className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <StatusBadge tone="amber" mono={false}>
              Physiological Alerts ({snapshot.alerts.length})
            </StatusBadge>
          </div>
          <div className="space-y-1">
            {snapshot.alerts.map((a) => (
              <div key={a.id} className="text-xs text-[#f4f4f5] leading-relaxed">
                <span className="font-semibold">{a.title}:</span>{' '}
                <span className="text-[#a1a1aa]">{a.detail}</span>
              </div>
            ))}
          </div>
        </Surface>
      )}

      {/* Top KPI Strip: Oura + Weather + PK + Tasks */}
      <section aria-label="Briefing summary metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricTile
          label="Readiness & Sleep"
          value={
            <span className="inline-flex items-baseline gap-2">
              <span className={scoreColor(snapshot.oura.readiness)}>
                {snapshot.oura.readiness ?? '—'}
              </span>
              <span className="text-sm font-normal text-[#71717a]">/</span>
              <span className={cn('text-lg font-medium', scoreColor(snapshot.oura.sleep))}>
                {snapshot.oura.sleep ?? '—'}
              </span>
            </span>
          }
          metaLeft={snapshot.oura.sleepHours != null ? `${snapshot.oura.sleepHours}h sleep` : '—'}
          metaRight={`HRV ${snapshot.oura.hrvAvg ?? '—'} ms`}
        />

        <MetricTile
          label={`${snapshot.weather?.locationLabel ?? 'Durham'} Weather`}
          icon={<CloudRain className="w-3.5 h-3.5 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
          value={snapshot.weather ? `${snapshot.weather.temp}°C` : '—'}
          badge={
            <span className="text-[11px] text-[#a1a1aa] truncate max-w-[110px] block">
              {snapshot.weather?.label ?? 'Syncing…'}
            </span>
          }
          metaLeft={
            showEvening && snapshot.weather?.highTomorrow != null
              ? `Tmrw ${Math.round(snapshot.weather.highTomorrow)}° / ${Math.round(snapshot.weather.lowTomorrow ?? 0)}°`
              : `Next 4h rain ${snapshot.weather?.rainNext4hMaxPct ?? 0}%`
          }
          metaRight={
            showEvening && snapshot.weather?.rainTomorrowMaxPct != null
              ? `${snapshot.weather.rainTomorrowMaxPct}% rain`
              : `AQI ${snapshot.weather?.aqi ?? '—'}`
          }
        />

        <MetricTile
          label="Meds & Serum PK"
          icon={<Pill className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.5} aria-hidden="true" />}
          value={snapshot.meds.currentSerumNgMl.toFixed(1)}
          unit="ng/mL now"
          metaLeft={`23:00 est ${snapshot.meds.bedtimeProjectedNgMl.toFixed(1)} ng/mL`}
          metaRight={`${snapshot.meds.totalDailyMg} mg today`}
        />

        <MetricTile
          label="Tasks & Schedule"
          icon={<ListTodo className="w-3.5 h-3.5 text-amber-300" strokeWidth={1.5} aria-hidden="true" />}
          value={snapshot.reminders.dueTodayCount + snapshot.reminders.overdueCount}
          unit="due / overdue"
          metaLeft={`${snapshot.calendar.todayCount} calendar events`}
          metaRight={`${snapshot.reminders.velocityToday?.completed ?? 0} done`}
        />
      </section>

      {/* Email Triage Section */}
      {showEmail && (
        <Surface variant="primary" padding="md" className="space-y-4">
          <SectionHeader
            title="AI Morning Inbox Triage"
            icon={<Inbox className="w-4 h-4 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
            meta={
              <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-[#16181c] border border-white/[0.08] text-[#a1a1aa]">
                {snapshot.emailBrief?.total_unread ?? 0} unread · {urgentEmails.length} urgent
              </span>
            }
            actions={
              snapshot.emailBrief?.generated_at ? (
                <span className="text-[11px] font-mono tabular-nums text-[#71717a]">
                  Synced {snapshot.emailBrief.generated_at.slice(0, 16).replace('T', ' ')}
                </span>
              ) : null
            }
          />

          {snapshot.emailBrief ? (
            <>
              {snapshot.emailBrief.headline && (
                <p className="text-xs text-[#f4f4f5] bg-[#16181c] rounded-lg px-3.5 py-2.5 border border-white/[0.08] leading-relaxed">
                  {snapshot.emailBrief.headline}
                </p>
              )}

              {urgentEmails.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Urgent / Action Required</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {urgentEmails.map((item, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg bg-[#16181c] border border-rose-400/30 p-3.5 space-y-1.5 min-w-0"
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <span className="text-xs font-semibold text-[#f4f4f5] break-words min-w-0">
                            <span translate="no" className="font-mono text-[#a1a1aa] mr-1">
                              [{item.account}]
                            </span>
                            {item.subject}
                          </span>
                          {item.mail_link && (
                            <a
                              href={item.mail_link}
                              aria-label={`Open email: ${item.subject ?? 'message'}`}
                              className="shrink-0 text-[#93c5fd] hover:underline inline-flex items-center gap-1 text-[11px] font-medium"
                            >
                              <span>Open</span>
                              <ExternalLink className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                            </a>
                          )}
                        </div>
                        <p className="text-xs text-[#a1a1aa] leading-relaxed">{item.summary}</p>
                        {item.action && (
                          <p className="text-[11px] text-amber-300 font-medium">
                            Action: {item.action}
                            {item.deadline ? ` (${item.deadline})` : ''}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {worthKnowing.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#71717a]">
                    Worth Knowing
                  </div>
                  <ul className="space-y-1.5">
                    {worthKnowing.map((item, idx) => (
                      <li
                        key={idx}
                        className="text-xs text-[#a1a1aa] flex items-start justify-between gap-3 bg-[#16181c] border border-white/[0.06] rounded-lg px-3 py-2.5 min-w-0"
                      >
                        <span className="min-w-0 leading-relaxed">
                          <strong className="text-[#f4f4f5] font-medium">
                            <span translate="no" className="font-mono text-[#71717a] mr-1">
                              [{item.account}]
                            </span>
                            {item.subject}:
                          </strong>{' '}
                          {item.summary}
                        </span>
                        {item.mail_link && (
                          <a
                            href={item.mail_link}
                            aria-label={`Open email: ${item.subject ?? 'message'}`}
                            className="shrink-0 text-[#93c5fd] text-[11px] font-medium hover:underline"
                          >
                            Open
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(snapshot.emailBrief.low_priority_count ?? 0) > 0 && (
                <p className="text-[11px] text-[#71717a]">
                  Filtered {snapshot.emailBrief.low_priority_count} low-priority emails:{' '}
                  {snapshot.emailBrief.low_priority_note}
                </p>
              )}
            </>
          ) : (
            <div className="rounded-lg bg-[#16181c] border border-dashed border-white/[0.08] p-4 text-xs text-[#a1a1aa]">
              No email triage snapshot recorded yet. Mac agent syncs this automatically each morning.
            </div>
          )}
        </Surface>
      )}

      {/* Schedule & Active Reminders */}
      {(showMorning || showEvening) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          <Surface variant="primary" padding="md" className="space-y-3">
            <SectionHeader
              title={view === 'evening' ? 'Tomorrow’s Schedule' : 'Schedule & Calendar'}
              icon={<Calendar className="w-4 h-4 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
              actions={
                <span className="text-[11px] font-mono tabular-nums text-[#71717a]">
                  {view === 'evening'
                    ? `${calendarEvents.length} events tomorrow`
                    : `${snapshot.calendar.scheduledMinsToday} mins booked today`}
                </span>
              }
            />

            {calendarEvents.length > 0 ? (
              <div className="space-y-1.5">
                {calendarEvents.slice(0, 8).map((ev, i) => (
                  <div
                    key={ev.id ?? i}
                    className="flex items-center justify-between gap-3 rounded-lg bg-[#16181c] border border-white/[0.06] px-3 py-2 text-xs min-w-0"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#f4f4f5] truncate">{ev.summary}</div>
                      {ev.location && (
                        <div className="text-[11px] text-[#71717a] truncate mt-0.5">{ev.location}</div>
                      )}
                    </div>
                    <span className="shrink-0 font-mono tabular-nums text-[11px] text-[#93c5fd]">
                      {ev.isFullDay ? 'All Day' : ev.start.slice(11, 16)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg bg-[#16181c] border border-dashed border-white/[0.08] p-4 text-xs text-[#a1a1aa]">
                {view === 'evening'
                  ? 'No scheduled events tomorrow.'
                  : 'No upcoming events on your calendar snapshot.'}
              </div>
            )}
          </Surface>

          <Surface variant="primary" padding="md" className="space-y-3">
            <SectionHeader
              title={`Priority Reminders (${snapshot.reminders.totalIncomplete})`}
              icon={<CheckCircle2 className="w-4 h-4 text-emerald-300" strokeWidth={1.5} aria-hidden="true" />}
              actions={
                <span className="text-[11px] font-mono tabular-nums text-[#71717a]">
                  {snapshot.reminders.overdueCount} overdue · {snapshot.reminders.flaggedCount} flagged
                </span>
              }
            />

            {topReminders.length > 0 ? (
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {topReminders.map((r, i) => (
                  <div
                    key={r.id ?? i}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[#16181c] border border-white/[0.06] px-3 py-2 text-xs min-w-0"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-[#f4f4f5] font-medium truncate">{r.title}</span>
                      <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#111214] border border-white/[0.08] text-[#a1a1aa]">
                        {r.list}
                      </span>
                    </div>
                    {r.dueDate && (
                      <span className="shrink-0 text-[11px] font-mono tabular-nums text-[#71717a]">
                        {r.dueDate.slice(5, 10)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg bg-[#16181c] border border-dashed border-white/[0.08] p-4 text-xs text-[#a1a1aa]">
                All caught up — no open reminders synced.
              </div>
            )}
          </Surface>
        </div>
      )}

      {/* Vitamins, Screen Time, Batteries & Finance */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <Surface variant="primary" padding="sm" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#a1a1aa]">
              Vitamins &amp; Stock
            </h2>
            <span className="text-[11px] font-mono tabular-nums text-[#71717a]">
              AM:{' '}
              <span className={snapshot.vitamins.amTaken ? 'text-emerald-300' : 'text-amber-300'}>
                {snapshot.vitamins.amTaken ? 'Done' : 'Pending'}
              </span>{' '}
              · PM:{' '}
              <span className={snapshot.vitamins.pmTaken ? 'text-emerald-300' : 'text-amber-300'}>
                {snapshot.vitamins.pmTaken ? 'Done' : 'Pending'}
              </span>
            </span>
          </div>
          {snapshot.vitamins.stock.length > 0 ? (
            <div className="space-y-1.5">
              {snapshot.vitamins.stock.map((v) => (
                <div
                  key={v.name}
                  className="flex items-center justify-between gap-2 text-xs py-1 border-b border-white/[0.04] last:border-0"
                >
                  <span className="text-[#f4f4f5] truncate">{v.name}</span>
                  <span
                    className={cn(
                      'font-mono tabular-nums text-[11px] shrink-0',
                      v.daysRemaining <= 7 ? 'text-rose-300 font-semibold' : 'text-[#a1a1aa]',
                    )}
                  >
                    {v.count} left ({v.daysRemaining}d)
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#71717a]">No supplement inventory recorded.</p>
          )}
        </Surface>

        <Surface variant="primary" padding="sm" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#a1a1aa]">
              Batteries &amp; Screen Time
            </h2>
            {snapshot.screentime && (
              <span className="text-[11px] font-mono tabular-nums text-[#93c5fd]">
                {formatHoursMins(snapshot.screentime.combinedSec)} screen
              </span>
            )}
          </div>
          {snapshot.screentime && (
            <div className="flex items-center gap-4 text-xs text-[#f4f4f5] bg-[#16181c] border border-white/[0.06] rounded-lg px-3 py-2 font-mono tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Laptop className="w-3.5 h-3.5 text-[#a1a1aa]" strokeWidth={1.5} aria-hidden="true" />
                {formatHoursMins(snapshot.screentime.macSec)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-[#a1a1aa]" strokeWidth={1.5} aria-hidden="true" />
                {formatHoursMins(snapshot.screentime.iphoneSec)}
              </span>
            </div>
          )}
          <div className="space-y-1.5">
            {batteryList.map(([key, b]) => (
              <div
                key={key}
                className="flex items-center justify-between gap-2 text-xs py-1 border-b border-white/[0.04] last:border-0"
              >
                <span className="text-[#f4f4f5] inline-flex items-center gap-1.5 min-w-0">
                  {b.charging ? (
                    <BatteryCharging className="w-3.5 h-3.5 text-emerald-300 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                  ) : (
                    <Battery className="w-3.5 h-3.5 text-[#71717a] shrink-0" strokeWidth={1.5} aria-hidden="true" />
                  )}
                  <span className="truncate">{b.label}</span>
                </span>
                <span
                  className={cn(
                    'font-mono tabular-nums text-[11px] shrink-0',
                    b.percent !== null && b.percent <= 20 ? 'text-rose-300 font-semibold' : 'text-[#f4f4f5]',
                  )}
                >
                  {b.percent !== null ? `${b.percent}%` : '—'}
                </span>
              </div>
            ))}
          </div>
        </Surface>

        <Surface variant="primary" padding="sm" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#a1a1aa]">
              Finance &amp; Balances
            </h2>
            <Wallet className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.5} aria-hidden="true" />
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#a1a1aa]">Total Savings</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-300">
                {snapshot.finance.savings.displayValue}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#a1a1aa] inline-flex items-center gap-1.5">
                <CreditCard className="w-3 h-3 text-[#71717a]" strokeWidth={1.5} aria-hidden="true" />
                <span>Zable (Cycle)</span>
              </span>
              <span className="font-mono tabular-nums text-[#f4f4f5]">
                {formatGbp(snapshot.finance.spending.zableMonthGbp)}
                <span className="text-[#71717a]"> / £{snapshot.finance.spending.zableCapGbp ?? 200}</span>
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#a1a1aa]">Spend Today</span>
              <span className="font-mono tabular-nums text-[#f4f4f5]">
                {formatGbp(snapshot.finance.spending.todayGbp)}
              </span>
            </div>
            {snapshot.finance.gold && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#a1a1aa]">Gold (3.66g)</span>
                <span
                  className={cn(
                    'font-mono tabular-nums',
                    snapshot.finance.gold.isProfit ? 'text-emerald-300' : 'text-rose-300',
                  )}
                >
                  {formatGbp(snapshot.finance.gold.currentValue)} (
                  {snapshot.finance.gold.isProfit ? '+' : '−'}
                  {formatGbp(Math.abs(snapshot.finance.gold.profitLossGbp))})
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#a1a1aa]">Humber Tag</span>
              <span className="font-mono tabular-nums text-[#f4f4f5]">
                {snapshot.finance.humberBridge.displayValue}
              </span>
            </div>
          </div>
        </Surface>
      </div>
    </div>
  );
}
