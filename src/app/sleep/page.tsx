import { SleepLabClient } from '@/components/SleepLabClient';
import { getSleepLabData } from '@/lib/ui/telemetry-queries';

export const dynamic = 'force-dynamic';

export default async function SleepLabPage({
  searchParams,
}: {
  searchParams: Promise<{ night?: string; day?: string }>;
}) {
  const resolved = await searchParams;
  const data = await getSleepLabData(resolved.night, resolved.day);
  return <SleepLabClient data={data} />;
}
