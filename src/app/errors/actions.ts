'use server';

import { revalidatePath } from 'next/cache';
import { type ErrorStatus, updateSystemErrorStatus } from '@/lib/hub/error-logger';

export async function setErrorStatusAction(id: number, status: ErrorStatus) {
  try {
    const updated = await updateSystemErrorStatus(id, status);
    if (!updated) {
      return { ok: false as const, error: 'Error entry not found' };
    }
    revalidatePath('/errors');
    return { ok: true as const, status: updated.status, resolvedAt: updated.resolvedAt?.toISOString() ?? null };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Failed to update status',
    };
  }
}
