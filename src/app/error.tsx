'use client';

import { RouteErrorFallback } from '@/components/ui/DataState';

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteErrorFallback
      title="Telemetry View Interrupted"
      message={
        error.message ||
        'An unexpected rendering issue occurred while loading this instrument view. Try reloading the telemetry query.'
      }
      onReset={reset}
    />
  );
}
