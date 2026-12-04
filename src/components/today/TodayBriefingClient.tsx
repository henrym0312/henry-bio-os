'use client';

import { useState } from 'react';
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
  ListTodo,
  Moon,
  Pill,
  Smartphone,
  Sparkles,
  Sun,
  Wallet,
} from 'lucide-react';
import type { HubSnapshot } from '@/lib/hub/snapshot';
import { cn } from '@/lib/utils';

type BriefView = 'morning' | 'email' | 'evening' | 'all';

function formatHoursMins(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function scoreColor(score: number | null): string {
  if (score === null) return 'text-[#8E8E93]';
  if (score >= 85) return 'text-[#30D158]';
  if (score >= 70) return 'text-[#0A84FF]';
  if (score >= 55) return 'text-[#FF9F0A]';
  return 'text-[#FF453A]';
}

export function TodayBriefingClient({
  snapshot,
  initialView,
}: {
  snapshot: HubSnapshot;
  initialView: BriefView;
}) {
  const [view, setView] = useState<BriefView>(initialView);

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

  const dateFormatted = new Date(`${snapshot.londonDay}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const urgentEmails = snapshot.emailBrief?.urgent ?? [];
  const worthKnowing = snapshot.emailBrief?.worth_knowing ?? [];
  const topReminders = snapshot.reminders.items.slice(0, 12);
  const batteryList = Object.entries(snapshot.batteries);

  return (
    <div className="space-y-6">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#F5F5F7]">
            Live Daily Briefing
          </h1>
          <p className="text-xs text-[#8E8E93] mt-0.5">
            {dateFormatted} · Updated {snapshot.londonTime} UK
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-[#141416] border border-white/[0.08] p-1 gap-1 self-start">
          {(
            [
              { id: 'morning', label: 'Morning', icon: Sun },
              { id: 'email', label: 'Inbox', icon: Inbox },
              { id: 'evening', label: 'Evening', icon: Moon },
              { id: 'all', label: 'Full Hub', icon: Sparkles },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = view === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setView(tab.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors',
                  active
                    ? 'bg-[#0A84FF] text-white'
                    : 'text-[#8E8E93] hover:text-[#F5F5F7]',
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Alerts */}
      {snapshot.alerts.length > 0 && (
        <div className="rounded-xl bg-[#FF9F0A]/10 border border-[#FF9F0A]/35 p-3.5 space-y-1.5">
          <div className="text-xs font-semibold text-[#FF9F0A] flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            Physiological Alerts ({snapshot.alerts.length})
          </div>
          {snapshot.alerts.map((a) => (
            <div key={a.id} className="text-xs text-[#F5F5F7]">
              <span className="font-medium">{a.title}:</span>{' '}
              <span className="text-[#8E8E93]">{a.detail}</span>
            </div>
          ))}
        </div>
      )}

      {/* Top KPI Strip: Oura + Weather + PK */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-[#141416] border border-white/[0.08] p-4">
          <div className="text-[11px] font-mono uppercase text-[#8E8E93]">Readiness & Sleep</div>
          <div className="mt-1.5 flex items-baseline gap-2.5">
            <span className={cn('text-2xl font-semibold tabular-nums', scoreColor(snapshot.oura.readiness))}>
              {snapshot.oura.readiness ?? '--'}
            </span>
            <span className="text-xs text-[#8E8E93]">/</span>
            <span className={cn('text-lg font-medium tabular-nums', scoreColor(snapshot.oura.sleep))}>
              {snapshot.oura.sleep ?? '--'} sleep
            </span>
          </div>
          <div className="mt-1 text-[11px] text-[#8E8E93] font-mono">
            {snapshot.oura.sleepHours != null ? `${snapshot.oura.sleepHours}h` : '--'} · HRV{' '}
            {snapshot.oura.hrvAvg ?? '--'} ms
          </div>
        </div>

        <div className="rounded-xl bg-[#141416] border border-white/[0.08] p-4">
          <div className="text-[11px] font-mono uppercase text-[#8E8E93] flex items-center justify-between">
            <span>{snapshot.weather?.locationLabel ?? 'Durham'} Weather</span>
            <CloudRain className="w-3.5 h-3.5 text-[#0A84FF]" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums text-[#F5F5F7]">
              {snapshot.weather ? `${snapshot.weather.temp}°C` : '--'}
            </span>
            <span className="text-xs text-[#8E8E93] truncate">
              {snapshot.weather?.label ?? 'Syncing'}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-[#8E8E93] font-mono">
            {showEvening && snapshot.weather?.highTomorrow != null
              ? `Tmrw ${Math.round(snapshot.weather.highTomorrow)}°/${Math.round(snapshot.weather.lowTomorrow ?? 0)}° · ${snapshot.weather.rainTomorrowMaxPct ?? 0}% rain`
              : `Next 4h rain: ${snapshot.weather?.rainNext4hMaxPct ?? 0}% · AQI ${snapshot.weather?.aqi ?? '--'}`}
          </div>
        </div>

        <div className="rounded-xl bg-[#141416] border border-white/[0.08] p-4">
          <div className="text-[11px] font-mono uppercase text-[#8E8E93] flex items-center justify-between">
            <span>Meds & Serum PK</span>
            <Pill className="w-3.5 h-3.5 text-[#30D158]" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums text-[#F5F5F7]">
              {snapshot.meds.currentSerumNgMl.toFixed(1)}
            </span>
            <span className="text-xs text-[#8E8E93]">ng/mL now</span>
          </div>
          <div className="mt-1 text-[11px] text-[#8E8E93] font-mono">
            23:00 est: {snapshot.meds.bedtimeProjectedNgMl.toFixed(1)} ng/mL · {snapshot.meds.totalDailyMg}mg today
          </div>
        </div>

        <div className="rounded-xl bg-[#141416] border border-white/[0.08] p-4">
          <div className="text-[11px] font-mono uppercase text-[#8E8E93] flex items-center justify-between">
            <span>Tasks & Schedule</span>
            <ListTodo className="w-3.5 h-3.5 text-[#FF9F0A]" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums text-[#F5F5F7]">
              {snapshot.reminders.dueTodayCount + snapshot.reminders.overdueCount}
            </span>
            <span className="text-xs text-[#8E8E93]">due / overdue</span>
          </div>
          <div className="mt-1 text-[11px] text-[#8E8E93] font-mono">
            {snapshot.calendar.todayCount} calendar events · {snapshot.reminders.velocityToday?.completed ?? 0} done
          </div>
        </div>
      </div>

      {/* Email Triage Section */}
      {showEmail && (
        <section className="rounded-xl bg-[#141416] border border-white/[0.08] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Inbox className="w-4 h-4 text-[#0A84FF]" />
              <h2 className="text-sm font-semibold text-[#F5F5F7]">AI Morning Inbox Triage</h2>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#1C1C1E] text-[#8E8E93]">
                {snapshot.emailBrief?.total_unread ?? 0} unread · {urgentEmails.length} urgent
              </span>
            </div>
            {snapshot.emailBrief?.generated_at && (
              <span className="text-[11px] font-mono text-[#8E8E93]">
                Synced {snapshot.emailBrief.generated_at.slice(0, 16).replace('T', ' ')}
              </span>
            )}
          </div>

          {snapshot.emailBrief ? (
            <>
              {snapshot.emailBrief.headline && (
                <p className="text-xs text-[#F5F5F7] bg-[#1C1C1E]/70 rounded-lg px-3.5 py-2.5 border border-white/[0.06]">
                  {snapshot.emailBrief.headline}
                </p>
              )}

              {urgentEmails.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#FF453A]">
                    Urgent / Action Required
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {urgentEmails.map((item, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg bg-[#FF453A]/10 border border-[#FF453A]/30 p-3 space-y-1"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-[#F5F5F7]">
                            [{item.account}] {item.subject}
                          </span>
                          {item.mail_link && (
                            <a
                              href={item.mail_link}
                              className="shrink-0 text-[#0A84FF] hover:underline inline-flex items-center gap-1 text-[11px]"
                            >
                              Open <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        <p className="text-xs text-[#D1D1D6]">{item.summary}</p>
                        {item.action && (
                          <p className="text-[11px] text-[#FF9F0A] font-medium">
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
                <div className="space-y-1.5">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#8E8E93]">
                    Worth Knowing
                  </div>
                  <ul className="space-y-1.5">
                    {worthKnowing.map((item, idx) => (
                      <li
                        key={idx}
                        className="text-xs text-[#D1D1D6] flex items-start justify-between gap-3 bg-[#1C1C1E]/40 rounded-lg px-3 py-2"
                      >
                        <span>
                          <strong className="text-[#F5F5F7]">[{item.account}] {item.subject}:</strong>{' '}
                          {item.summary}
                        </span>
                        {item.mail_link && (
                          <a
                            href={item.mail_link}
                            className="shrink-0 text-[#0A84FF] text-[11px] hover:underline"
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
                <p className="text-[11px] text-[#8E8E93]">
                  Filtered {snapshot.emailBrief.low_priority_count} low-priority emails:{' '}
                  {snapshot.emailBrief.low_priority_note}
                </p>
              )}
            </>
          ) : (
            <p className="text-xs text-[#8E8E93]">
              No email triage snapshot recorded yet. Mac agent syncs this automatically each morning.
            </p>
          )}
        </section>
      )}

      {/* Schedule & Active Reminders */}
      {(showMorning || showEvening) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="rounded-xl bg-[#141416] border border-white/[0.08] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#F5F5F7] flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#0A84FF]" />
                {view === 'evening' ? "Tomorrow's Schedule" : 'Schedule & Calendar'}
              </h2>
              <span className="text-[11px] font-mono text-[#8E8E93]">
                {view === 'evening'
                  ? `${calendarEvents.length} events tomorrow`
                  : `${snapshot.calendar.scheduledMinsToday} mins booked today`}
              </span>
            </div>
            {calendarEvents.length > 0 ? (
              <div className="space-y-2">
                {calendarEvents.slice(0, 8).map((ev, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-3 rounded-lg bg-[#1C1C1E]/60 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#F5F5F7] truncate">{ev.summary}</div>
                      {ev.location && (
                        <div className="text-[11px] text-[#8E8E93] truncate">{ev.location}</div>
                      )}
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-[#0A84FF]">
                      {ev.isFullDay ? 'All Day' : ev.start.slice(11, 16)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#8E8E93]">
                {view === 'evening'
                  ? 'No scheduled events tomorrow.'
                  : 'No upcoming events on your calendar snapshot.'}
              </p>
            )}
          </section>

          <section className="rounded-xl bg-[#141416] border border-white/[0.08] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#F5F5F7] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#30D158]" />
                Priority Reminders ({snapshot.reminders.totalIncomplete})
              </h2>
              <span className="text-[11px] font-mono text-[#8E8E93]">
                {snapshot.reminders.overdueCount} overdue · {snapshot.reminders.flaggedCount} flagged
              </span>
            </div>
            {topReminders.length > 0 ? (
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {topReminders.map((r, i) => (
                  <div
                    key={r.id ?? i}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[#1C1C1E]/60 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="text-[#F5F5F7] font-medium">{r.title}</span>
                      <span className="ml-2 text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-[#8E8E93]">
                        {r.list}
                      </span>
                    </div>
                    {r.dueDate && (
                      <span className="shrink-0 text-[11px] font-mono text-[#8E8E93]">
                        {r.dueDate.slice(5, 10)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#8E8E93]">All caught up — no open reminders synced.</p>
            )}
          </section>
        </div>
      )}

      {/* Vitamins, Screen Time, Batteries & Finance */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <section className="rounded-xl bg-[#141416] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8E8E93]">
              Vitamins & Stock
            </h3>
            <span className="text-[11px] font-mono">
              AM:{' '}
              <span className={snapshot.vitamins.amTaken ? 'text-[#30D158]' : 'text-[#FF9F0A]'}>
                {snapshot.vitamins.amTaken ? 'Done' : 'Pending'}
              </span>{' '}
              · PM:{' '}
              <span className={snapshot.vitamins.pmTaken ? 'text-[#30D158]' : 'text-[#FF9F0A]'}>
                {snapshot.vitamins.pmTaken ? 'Done' : 'Pending'}
              </span>
            </span>
          </div>
          <div className="space-y-1.5">
            {snapshot.vitamins.stock.map((v) => (
              <div key={v.name} className="flex items-center justify-between text-xs">
                <span className="text-[#D1D1D6]">{v.name}</span>
                <span
                  className={cn(
                    'font-mono text-[11px]',
                    v.daysRemaining <= 7 ? 'text-[#FF453A]' : 'text-[#8E8E93]',
                  )}
                >
                  {v.count} left ({v.daysRemaining}d)
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl bg-[#141416] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8E8E93]">
              Batteries & Screen Time
            </h3>
            {snapshot.screentime && (
              <span className="text-[11px] font-mono text-[#0A84FF]">
                {formatHoursMins(snapshot.screentime.combinedSec)} screen
              </span>
            )}
          </div>
          {snapshot.screentime && (
            <div className="flex items-center gap-4 text-xs text-[#D1D1D6] bg-[#1C1C1E]/60 rounded-lg px-3 py-2">
              <span className="inline-flex items-center gap-1.5">
                <Laptop className="w-3.5 h-3.5 text-[#8E8E93]" />
                {formatHoursMins(snapshot.screentime.macSec)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-[#8E8E93]" />
                {formatHoursMins(snapshot.screentime.iphoneSec)}
              </span>
            </div>
          )}
          <div className="space-y-1.5">
            {batteryList.map(([key, b]) => (
              <div key={key} className="flex items-center justify-between text-xs">
                <span className="text-[#D1D1D6] inline-flex items-center gap-1.5">
                  {b.charging ? (
                    <BatteryCharging className="w-3.5 h-3.5 text-[#30D158]" />
                  ) : (
                    <Battery className="w-3.5 h-3.5 text-[#8E8E93]" />
                  )}
                  {b.label}
                </span>
                <span
                  className={cn(
                    'font-mono text-[11px]',
                    b.percent !== null && b.percent <= 20 ? 'text-[#FF453A]' : 'text-[#F5F5F7]',
                  )}
                >
                  {b.percent !== null ? `${b.percent}%` : '--'}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl bg-[#141416] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8E8E93]">
              Finance & Balances
            </h3>
            <Wallet className="w-3.5 h-3.5 text-[#30D158]" />
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#8E8E93]">Total Savings</span>
              <span className="font-mono font-semibold text-[#30D158]">
                {snapshot.finance.savings.displayValue}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#8E8E93] inline-flex items-center gap-1">
                <CreditCard className="w-3 h-3" /> Zable (Month)
              </span>
              <span className="font-mono text-[#F5F5F7]">
                £{snapshot.finance.spending.zableMonthGbp.toFixed(2)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#8E8E93]">Spend Today</span>
              <span className="font-mono text-[#F5F5F7]">
                £{snapshot.finance.spending.todayGbp.toFixed(2)}
              </span>
            </div>
            {snapshot.finance.gold && (
              <div className="flex items-center justify-between">
                <span className="text-[#8E8E93]">Gold (3.66g)</span>
                <span
                  className={cn(
                    'font-mono',
                    snapshot.finance.gold.isProfit ? 'text-[#30D158]' : 'text-[#FF453A]',
                  )}
                >
                  £{snapshot.finance.gold.currentValue.toFixed(2)} (
                  {snapshot.finance.gold.isProfit ? '+' : ''}
                  £{snapshot.finance.gold.profitLossGbp.toFixed(2)})
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-[#8E8E93]">Humber Tag</span>
              <span className="font-mono text-[#F5F5F7]">
                {snapshot.finance.humberBridge.displayValue}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
