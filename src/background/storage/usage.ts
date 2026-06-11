import type { MonthlyUsage } from '../../shared/contracts';
import { local, readRaw, withSerializedWrite, writeRaw } from './area';
import { monthlyUsageSchema } from './schemas';

/**
 * Monthly AI spend ledger. One record for the current calendar month (UTC);
 * a new month implicitly resets the ledger (the stored record is simply
 * superseded). Costs are best-available (real provider usage when reported,
 * chars/4 estimate otherwise) — a transparency hint, not billing truth.
 */

const USAGE_KEY = '__signalx_usage_v1';

export function monthOf(now: Date): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Current month's usage; missing/corrupt/stale records read as zero. */
export async function getMonthlyUsage(now = new Date()): Promise<MonthlyUsage> {
  const raw = await readRaw(local(), USAGE_KEY);
  const month = monthOf(now);
  const parsed = monthlyUsageSchema.safeParse(raw);
  if (!parsed.success || parsed.data.month !== month) {
    return { month, totalUsd: 0, requests: 0 };
  }
  return parsed.data;
}

/** Add one generation's cost to the ledger (serialized read-modify-write). */
export async function recordUsage(costUsd: number, now = new Date()): Promise<void> {
  await withSerializedWrite(USAGE_KEY, async () => {
    const cur = await getMonthlyUsage(now);
    const next: MonthlyUsage = {
      month: cur.month,
      totalUsd: Math.round((cur.totalUsd + Math.max(0, costUsd)) * 1_000_000) / 1_000_000,
      requests: cur.requests + 1,
    };
    await writeRaw(local(), USAGE_KEY, next);
  });
}
