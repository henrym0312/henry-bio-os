import { TodayBriefingClient } from '@/components/today/TodayBriefingClient';
import { getHubSnapshot } from '@/lib/hub/snapshot';

export const dynamic = 'force-dynamic';

export default async function TodayPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const [params, snapshot] = await Promise.all([searchParams, getHubSnapshot()]);
  const requested = params.view?.toLowerCase();

  const hour = parseInt(snapshot.londonTime.slice(0, 2), 10);
  const autoView =
    hour < 12 ? 'morning' : hour >= 19 ? 'evening' : 'all';

  const initialView =
    requested === 'morning' || requested === 'email' || requested === 'evening' || requested === 'all'
      ? requested
      : autoView;

  return <TodayBriefingClient snapshot={snapshot} initialView={initialView} />;
}
