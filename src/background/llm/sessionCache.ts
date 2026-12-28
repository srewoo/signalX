import { z } from 'zod';
import type { ProviderId, Research, SourceComparison } from '../../shared/contracts';
import { log } from '../logger';
import { readRaw, session, withSerializedWrite, writeRaw } from '../storage/area';
import { citedSourceSchema } from '../storage/schemas';
import { PROMPT_VERSION } from './prompts';

/**
 * Paid results kept for the browser session, so going back to one costs nothing.
 * storage.session rather than a variable: Chrome stops an idle worker within
 * about 30 seconds, and its variables with it.
 */

const MAX_ENTRIES = 30;

export interface ResultKey {
  readonly clusterId: string;
  readonly provider: ProviderId;
  readonly model: string;
  readonly language: string;
}

const idOf = (k: ResultKey): string => [PROMPT_VERSION, k.provider, k.model, k.language, k.clusterId].join(':');

function sessionCache<T>(storageKey: string, schema: z.ZodType) {
  const mapSchema = z.record(z.string(), schema);
  const readMap = async (): Promise<Record<string, T>> => {
    const parsed = mapSchema.safeParse(await readRaw(session(), storageKey));
    return parsed.success ? (parsed.data as Record<string, T>) : {};
  };
  return {
    read: async (key: ResultKey): Promise<T | null> => (await readMap())[idOf(key)] ?? null,
    /** Best effort: a full cache must not fail a result the reader has paid for. */
    write: async (key: ResultKey, value: T): Promise<void> => {
      try {
        await withSerializedWrite(storageKey, async () => {
          const others = Object.entries(await readMap()).filter(([k]) => k !== idOf(key));
          await writeRaw(session(), storageKey, Object.fromEntries([...others, [idOf(key), value]].slice(-MAX_ENTRIES)));
        });
      } catch (e) {
        log.warn('result cache write failed; continuing', { storageKey, reason: e instanceof Error ? e.name : 'unknown' });
      }
    },
  };
}

export const comparisonCache = sessionCache<SourceComparison>('__signalx_compare_v1', z.object({
  clusterId: z.string(),
  commonFacts: z.array(z.string()),
  perspectives: z.array(z.object({ sourceName: z.string(), perspective: z.string() })),
  coverageDifferences: z.string(),
  sources: z.array(citedSourceSchema).optional(),
}));

export const researchCache = sessionCache<Research>('__signalx_research_v1', z.object({
  clusterId: z.string(),
  background: z.string(),
  sources: z.array(z.object({ title: z.string(), url: z.string() })),
  model: z.string(),
  estCostUsd: z.number(),
  cached: z.boolean(),
}));
