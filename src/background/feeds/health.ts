import { z } from 'zod';
import { local, readRaw, withSerializedWrite, writeRaw } from '../storage/area';

/**
 * Per-source fetch-health ledger — the in-product half of feed contract
 * monitoring (the CI half curl-checks the registry weekly). Records the
 * outcome of every source fetch during aggregation; consecutive failures mark
 * a source as degraded so format breakage (especially the Google News proxy)
 * surfaces in Settings instead of silently shrinking feeds.
 */

const KEY = '__signalx_feedhealth_v1';
const MAX_SOURCES = 80;
/** Consecutive failures before a source is reported as degraded. */
export const DEGRADED_AFTER = 3;

export interface SourceHealth {
  readonly sourceId: string;
  readonly consecutiveFailures: number;
  readonly lastOkAt: string | null; // ISO, null = never succeeded
}

const entrySchema = z.object({
  consecutiveFailures: z.number().int().min(0),
  lastOkAt: z.string().nullable(),
});

const mapSchema = z.record(z.string(), entrySchema);

type HealthMap = Record<string, z.infer<typeof entrySchema>>;

async function readMap(): Promise<HealthMap> {
  const raw = await readRaw(local(), KEY);
  const parsed = mapSchema.safeParse(raw);
  return parsed.success ? parsed.data : {};
}

/** Record one aggregation round's outcomes. Best-effort; never throws. */
export async function recordFetchOutcomes(
  outcomes: ReadonlyMap<string, boolean>,
  now = new Date(),
): Promise<void> {
  if (outcomes.size === 0) return;
  try {
    await withSerializedWrite(KEY, async () => {
      const map = await readMap();
      for (const [sourceId, ok] of outcomes) {
        const prev = map[sourceId];
        map[sourceId] = ok
          ? { consecutiveFailures: 0, lastOkAt: now.toISOString() }
          : {
              consecutiveFailures: (prev?.consecutiveFailures ?? 0) + 1,
              lastOkAt: prev?.lastOkAt ?? null,
            };
      }
      const keys = Object.keys(map);
      if (keys.length > MAX_SOURCES) {
        for (const k of keys.slice(0, keys.length - MAX_SOURCES)) delete map[k];
      }
      await writeRaw(local(), KEY, map);
    });
  } catch {
    /* health is advisory — never fail the feed for it */
  }
}

/** All tracked sources, most-broken first. */
export async function getSourceHealth(): Promise<readonly SourceHealth[]> {
  const map = await readMap();
  return Object.entries(map)
    .map(([sourceId, e]) => ({
      sourceId,
      consecutiveFailures: e.consecutiveFailures,
      lastOkAt: e.lastOkAt,
    }))
    .sort((a, b) => b.consecutiveFailures - a.consecutiveFailures);
}
