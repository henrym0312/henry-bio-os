import Link from 'next/link';
import { getHubSnapshot } from '@/lib/hub/snapshot';
import { listSystemErrors } from '@/lib/hub/error-logger';

export const dynamic = 'force-dynamic';

type HealthState = 'live' | 'stale' | 'issue' | 'missing';

interface SourceRow {
  name: string;
  currentData: string;
  lastUpdatedIso: string | null;
  lastUpdatedLabel?: string;
  howItUpdates: string;
  expectedMaxAgeMins: number;
  errorMatch?: string[];
}

function formatAge(iso: string | null, fallbackLabel?: string): {
  ageText: string;
  exactText: string;
  ageMins: number | null;
} {
  if (!iso) {
    return {
      ageText: fallbackLabel ?? 'Never',
      exactText: fallbackLabel ?? 'No timestamp recorded',
      ageMins: null,
    };
  }
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    return { ageText: iso, exactText: iso, ageMins: null };
  }
  const diffMins = Math.max(0, Math.round((Date.now() - ms) / 60_000));
  let ageText = `${diffMins}m ago`;
  if (diffMins < 1) ageText = 'Just now';
  else if (diffMins >= 60 * 24) {
    const days = Math.floor(diffMins / (60 * 24));
    const hrs = Math.floor((diffMins % (60 * 24)) / 60);
    ageText = hrs > 0 ? `${days}d ${hrs}h ago` : `${days}d ago`;
  } else if (diffMins >= 60) {
    const hrs = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    ageText = mins > 0 ? `${hrs}h ${mins}m ago` : `${hrs}h ago`;
  }

  const exactText = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ms));

  return { ageText, exactText, ageMins: diffMins };
}

function badgeClasses(state: HealthState): string {
  switch (state) {
    case 'live':
      return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300';
    case 'stale':
      return 'border-amber-500/30 bg-amber-500/10 text-amber-300';
    case 'issue':
      return 'border-rose-500/30 bg-rose-500/10 text-rose-300';
    case 'missing':
      return 'border-zinc-700 bg-zinc-800/70 text-zinc-400';
  }
}

function badgeLabel(state: HealthState): string {
  switch (state) {
    case 'live':
      return 'Live';
    case 'stale':
      return 'Stale';
    case 'issue':
      return 'Issue';
    case 'missing':
      return 'No Data';
  }
}

export default async function StatusPage() {
  const [snap, openErrors] = await Promise.all([
    getHubSnapshot(),
    listSystemErrors('open', 100),
  ]);

  const nonOuraErrors = openErrors.filter(
    (e) => !e.source.toLowerCase().includes('oura') && !e.message.toLowerCase().includes('oura'),
  );

  const macDevices = Object.entries(snap.batteries)
    .filter(([k]) => k !== 'oura' && k !== 'iphone')
    .map(([, v]) => `${v.label}: ${v.percent ?? '--'}%${v.charging ? ' ⚡' : ''}`);
  const macUpdatedAt =
    Object.entries(snap.batteries).find(([k]) => k !== 'oura' && k !== 'iphone')?.[1]?.updatedAt ??
    null;
  const iphoneBat = snap.batteries.iphone;

  const rows: SourceRow[] = [
    {
      name: 'iPhone Battery',
      currentData: iphoneBat
        ? `${iphoneBat.percent ?? '--'}%${iphoneBat.charging ? ' (Charging)' : ''}`
        : 'No data',
      lastUpdatedIso: iphoneBat?.updatedAt ?? null,
      howItUpdates: 'iPhone Apple Shortcut (Charger / Automation) → POST /api/ingest/batch',
      expectedMaxAgeMins: 12 * 60,
      errorMatch: ['iphone', 'shortcut'],
    },
    {
      name: 'Mac & Peripherals',
      currentData: macDevices.length > 0 ? macDevices.join(' · ') : 'No devices reported',
      lastUpdatedIso: macUpdatedAt,
      howItUpdates: 'Mac Agent (every 5 min) → extract-battery.js → POST /api/ingest/batch',
      expectedMaxAgeMins: 30,
      errorMatch: ['battery'],
    },
    {
      name: 'Now Playing',
      currentData: snap.nowPlaying?.title
        ? `${snap.nowPlaying.title}${snap.nowPlaying.artist ? ` — ${snap.nowPlaying.artist}` : ''}`
        : snap.nowPlaying?.isPlaying === false
          ? 'Nothing playing'
          : 'No data',
      lastUpdatedIso: snap.nowPlaying?.updatedAt ?? macUpdatedAt,
      howItUpdates: 'Mac Agent (every 5 min) → extract-battery.js → POST /api/ingest/batch',
      expectedMaxAgeMins: 30,
    },
    {
      name: 'Media Playback (Today)',
      currentData: snap.mediaToday
        ? `${snap.mediaToday.audioPlaybackMins}m audio · ${snap.mediaToday.musicMins}m music · ${snap.mediaToday.tvActiveMins}m TV`
        : 'No data today',
      lastUpdatedIso: null,
      lastUpdatedLabel: snap.mediaToday ? `Today (${snap.londonDay})` : 'No data today',
      howItUpdates: 'Mac Agent (every 5 min, flushes every 30 min) → POST /api/ingest/media',
      expectedMaxAgeMins: 60,
      errorMatch: ['media'],
    },
    {
      name: 'Reminders',
      currentData: `${snap.reminders.totalIncomplete} open · ${snap.reminders.dueTodayCount} due today · ${snap.reminders.overdueCount} overdue`,
      lastUpdatedIso: snap.reminders.updatedAt,
      howItUpdates: 'Mac Agent (every 5 min) → ambient-reminders-sync → POST /api/ingest/batch',
      expectedMaxAgeMins: 45,
      errorMatch: ['reminders'],
    },
    {
      name: 'Calendar',
      currentData: `${snap.calendar.todayCount} events today (${snap.calendar.scheduledMinsToday}m scheduled)`,
      lastUpdatedIso: snap.calendar.updatedAt,
      howItUpdates: 'Mac Agent (every 1 hr) → sync_calendar.py → POST /api/ingest/calendar',
      expectedMaxAgeMins: 120,
      errorMatch: ['calendar'],
    },
    {
      name: 'Weather',
      currentData: snap.weather
        ? `${Math.round(snap.weather.temp ?? 0)}°C · ${snap.weather.label ?? 'Clear'}`
        : 'No weather cached',
      lastUpdatedIso: snap.weather?.updatedAt ?? null,
      howItUpdates: 'Cloud Sync (every 6h) & snapshot refresh → Open-Meteo',
      expectedMaxAgeMins: 60,
      errorMatch: ['weather'],
    },
    {
      name: 'Email Brief',
      currentData: snap.emailBrief?.headline
        ? `${snap.emailBrief.total_unread ?? 0} unread · ${snap.emailBrief.headline}`
        : 'No email brief today',
      lastUpdatedIso: snap.emailBrief?.generated_at ?? null,
      howItUpdates: 'Mac Agent (daily after 07:00) → triage_mail.py → POST /api/ingest/batch',
      expectedMaxAgeMins: 24 * 60,
      errorMatch: ['mail_triage', 'email'],
    },
    {
      name: 'Screen Time',
      currentData: snap.screentime
        ? `Latest: ${snap.screentime.maxDay ?? '--'} · ${Math.round(snap.screentime.combinedSec / 60)}m combined (${Math.round(snap.screentime.macSec / 60)}m Mac, ${Math.round(snap.screentime.iphoneSec / 60)}m iPhone)`
        : 'No data',
      lastUpdatedIso: null,
      lastUpdatedLabel: snap.screentime?.maxDay ?? 'No data',
      howItUpdates: 'Mac Agent (every 1 hr) → push_screentime.py → POST /api/ingest/screentime',
      expectedMaxAgeMins: 120,
      errorMatch: ['screentime'],
    },
    {
      name: 'ADHD Medication',
      currentData: `${snap.meds.totalDailyMg}mg today · ${Math.round(snap.meds.currentSerumNgMl)} ng/mL current`,
      lastUpdatedIso: null,
      lastUpdatedLabel: snap.meds.date,
      howItUpdates: 'iPhone Shortcut / iCloud ADHD_Med_Log.json → Mac Agent (every 5 min)',
      expectedMaxAgeMins: 24 * 60,
      errorMatch: ['meds'],
    },
    {
      name: 'Supplements & Vitamins',
      currentData: `AM: ${snap.vitamins.amTaken ? 'Taken' : 'Pending'} · PM: ${snap.vitamins.pmTaken ? 'Taken' : 'Pending'} · ${snap.vitamins.stock.length} tracked`,
      lastUpdatedIso: null,
      lastUpdatedLabel: snap.londonDay,
      howItUpdates: 'Mac Agent (on reminder change / 1 hr) → sync_supplements.py',
      expectedMaxAgeMins: 24 * 60,
      errorMatch: ['supplements'],
    },
    {
      name: 'Savings',
      currentData: `${snap.finance.savings.displayValue} (${snap.finance.savings.accounts.length} accounts)`,
      lastUpdatedIso: snap.finance.savings.updatedAt,
      howItUpdates: 'iPhone Scriptable ("Update Savings JSON") / Mac Agent → /api/ingest/batch',
      expectedMaxAgeMins: 48 * 60,
      errorMatch: ['savings'],
    },
    {
      name: 'Humber Bridge',
      currentData: snap.finance.humberBridge.displayValue,
      lastUpdatedIso: snap.finance.humberBridge.updatedAt,
      howItUpdates: 'Scriptable / Mac Agent → POST /api/ingest/batch',
      expectedMaxAgeMins: 48 * 60,
      errorMatch: ['humber'],
    },
    {
      name: 'Spending',
      currentData: `£${snap.finance.spending.todayGbp.toFixed(2)} today · £${snap.finance.spending.monthTotalGbp.toFixed(2)} this month`,
      lastUpdatedIso: null,
      lastUpdatedLabel: snap.londonDay,
      howItUpdates: 'iPhone Apple Pay Shortcut & Mac NatWest CSV drop → POST /api/ingest/spending',
      expectedMaxAgeMins: 48 * 60,
      errorMatch: ['spending', 'natwest'],
    },
    {
      name: 'Fuel Prices',
      currentData: `${snap.finance.fuel?.stationCount ?? 0} stations cached`,
      lastUpdatedIso: snap.finance.fuel?.updatedAt ?? null,
      howItUpdates: 'Mac Agent (every 2 hr) / Cloud Sync → Fuel Finder API',
      expectedMaxAgeMins: 180,
      errorMatch: ['fuel'],
    },
  ];

  const enriched = rows.map((row) => {
    const { ageText, exactText, ageMins } = formatAge(row.lastUpdatedIso, row.lastUpdatedLabel);
    const matchingErrors = nonOuraErrors.filter((err) => {
      const hay = `${err.platform} ${err.source} ${err.message}`.toLowerCase();
      return (row.errorMatch ?? []).some((m) => hay.includes(m));
    });

    let state: HealthState = 'live';
    if (matchingErrors.length > 0) {
      state = 'issue';
    } else if (ageMins === null && !row.lastUpdatedLabel) {
      state = 'missing';
    } else if (ageMins !== null && ageMins > row.expectedMaxAgeMins) {
      state = 'stale';
    }

    return { ...row, ageText, exactText, matchingErrors, state };
  });

  const counts = {
    live: enriched.filter((r) => r.state === 'live').length,
    stale: enriched.filter((r) => r.state === 'stale').length,
    issue: enriched.filter((r) => r.state === 'issue').length,
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 text-zinc-100">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Data Sources &amp; Live Status
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            All non-Oura telemetry feeds, latest values, update schedules, and open issues ·{' '}
            {snap.londonDay} {snap.londonTime} Europe/London
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-emerald-300">
            {counts.live} Live
          </span>
          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-amber-300">
            {counts.stale} Stale
          </span>
          <Link
            href="/errors"
            className="rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-rose-300 hover:bg-rose-500/20"
          >
            {counts.issue} Issues ({nonOuraErrors.length} open)
          </Link>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950/70">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-800 bg-zinc-900/60 text-xs uppercase tracking-wider text-zinc-400">
              <th className="px-4 py-3 font-medium">Data Point</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Current Live Data</th>
              <th className="px-4 py-3 font-medium">Last Updated</th>
              <th className="px-4 py-3 font-medium">How It Updates</th>
              <th className="px-4 py-3 font-medium">Issues</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70">
            {enriched.map((row) => (
              <tr key={row.name} className="align-top hover:bg-zinc-900/40">
                <td className="px-4 py-3.5 font-medium text-white whitespace-nowrap">
                  {row.name}
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap">
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeClasses(row.state)}`}
                  >
                    {badgeLabel(row.state)}
                  </span>
                </td>
                <td className="px-4 py-3.5 text-zinc-200 max-w-xs">{row.currentData}</td>
                <td className="px-4 py-3.5 whitespace-nowrap">
                  <div className="text-zinc-100">{row.ageText}</div>
                  <div className="text-xs text-zinc-500">{row.exactText}</div>
                </td>
                <td className="px-4 py-3.5 text-xs text-zinc-400 max-w-xs">
                  {row.howItUpdates}
                </td>
                <td className="px-4 py-3.5 text-xs">
                  {row.matchingErrors.length === 0 ? (
                    <span className="text-zinc-500">None</span>
                  ) : (
                    <div className="space-y-1">
                      {row.matchingErrors.map((err) => (
                        <Link
                          key={err.id}
                          href={`/errors?id=${err.id}`}
                          className="block rounded border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-rose-300 hover:bg-rose-500/20"
                        >
                          #{err.id}: {err.message.slice(0, 70)}
                        </Link>
                      ))}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
