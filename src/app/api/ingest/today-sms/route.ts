import { NextRequest, NextResponse } from 'next/server';
import { getAppUrl, verifyHubAuth } from '@/lib/env';
import { getHubSnapshot } from '@/lib/hub/snapshot';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = verifyHubAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const slot = (req.nextUrl.searchParams.get('slot') ?? 'morning').toLowerCase();
  const format = (req.nextUrl.searchParams.get('format') ?? 'text').toLowerCase();
  const snap = await getHubSnapshot();
  const baseUrl = getAppUrl();

  const dateLabel = new Date(`${snap.londonDay}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

  let text = '';
  let link = `${baseUrl}/today`;

  if (slot === 'email') {
    link = `${baseUrl}/today?view=email`;
    const urgentCount = snap.emailBrief?.urgent?.length ?? 0;
    const unreadCount = snap.emailBrief?.total_unread ?? 0;
    const headline = snap.emailBrief?.headline ?? 'No email digest synced yet today.';
    text = [
      `📬 Morning Inbox Brief (${dateLabel})`,
      `${unreadCount} unread · ${urgentCount} urgent`,
      headline,
      link,
    ].join('\n');
  } else if (slot === 'evening') {
    link = `${baseUrl}/today?view=evening`;
    const tomTemp =
      snap.weather?.highTomorrow != null && snap.weather?.lowTomorrow != null
        ? `Tomorrow ${Math.round(snap.weather.highTomorrow)}°/${Math.round(snap.weather.lowTomorrow)}°C (${snap.weather.rainTomorrowMaxPct ?? 0}% rain)`
        : 'Forecast ready';
    const doneTasks = snap.reminders.velocityToday?.completed ?? 0;
    const remLeft = snap.reminders.dueTodayCount + snap.reminders.overdueCount;
    const pkLine =
      snap.meds.bedtimeProjectedNgMl > 0
        ? ` · 23:00 PK ${snap.meds.bedtimeProjectedNgMl.toFixed(1)} ng/mL`
        : '';
    text = [
      `🌙 Evening Wrap (${dateLabel})`,
      `${doneTasks} tasks done · ${remLeft} open${pkLine}`,
      `${tomTemp} · PM vitamins: ${snap.vitamins.pmTaken ? 'Taken' : 'Pending'}`,
      link,
    ].join('\n');
  } else {
    link = `${baseUrl}/today?view=morning`;
    const sleepPart = snap.oura.sleep != null ? `Sleep ${snap.oura.sleep}` : 'Sleep --';
    const readyPart = snap.oura.readiness != null ? `Readiness ${snap.oura.readiness}` : 'Readiness --';
    const wxPart = snap.weather
      ? `${snap.weather.temp}°C ${snap.weather.label} (${snap.weather.rainNext4hMaxPct}% rain)`
      : 'Weather --';
    const urgentEmails = snap.emailBrief?.urgent?.length ?? 0;
    text = [
      `☀️ Morning Brief (${dateLabel})`,
      `${sleepPart} · ${readyPart} · ${wxPart}`,
      `${snap.calendar.todayCount} events · ${snap.reminders.dueTodayCount + snap.reminders.overdueCount} due tasks · ${urgentEmails} urgent emails`,
      link,
    ].join('\n');
  }

  if (format === 'json') {
    return NextResponse.json({ ok: true, slot, text, link });
  }

  return new NextResponse(text, {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
