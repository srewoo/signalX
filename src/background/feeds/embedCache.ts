import { z } from 'zod';
import type { Article, ProviderSettings, StoryCluster } from '../../shared/contracts';
import { embedTexts, embeddingsSupported } from '../llm/embeddings';
import { checkBudget } from '../llm/budget';
import { log } from '../logger';
import { readRaw, session, withSerializedWrite, writeRaw } from '../storage/area';
import { recordUsage } from '../storage/usage';
import { clusterArticles } from './cluster';
import { clusterArticlesByVectors } from './vectorCluster';

/**
 * Semantic clustering orchestrator + per-article vector cache
 * (chrome.storage.session, bounded). Only UNCACHED titles are sent to the
 * embeddings API, so steady-state feed refreshes embed a handful of new
 * articles. Every failure path — unsupported provider, budget cap, API error —
 * falls back to lexical clustering; feed loading must never break here.
 */

const CACHE_KEY = '__signalx_vectors_v1';
const CACHE_MAX_ENTRIES = 800;
/** 4 decimals ≈ 1e-4 precision: irrelevant to cosine ranking, 2x smaller JSON. */
const ROUND = 10_000;

const cacheSchema = z.record(z.array(z.number()));

async function readCache(): Promise<Record<string, number[]>> {
  const raw = await readRaw(session(), CACHE_KEY);
  const parsed = cacheSchema.safeParse(raw);
  return parsed.success ? parsed.data : {};
}

async function writeEntries(entries: ReadonlyMap<string, readonly number[]>): Promise<void> {
  try {
    await withSerializedWrite(CACHE_KEY, async () => {
      const map = await readCache();
      for (const [id, vec] of entries) {
        delete map[id];
        map[id] = vec.map((v) => Math.round(v * ROUND) / ROUND);
      }
      const keys = Object.keys(map);
      if (keys.length > CACHE_MAX_ENTRIES) {
        for (const k of keys.slice(0, keys.length - CACHE_MAX_ENTRIES)) delete map[k];
      }
      await writeRaw(session(), CACHE_KEY, map);
    });
  } catch {
    /* best-effort cache */
  }
}

/** Vectors for all articles (cache-first), or null when embedding fails. */
async function vectorsFor(
  articles: readonly Article[],
  settings: ProviderSettings,
): Promise<readonly (readonly number[])[] | null> {
  const cached = await readCache();
  const missing = articles.filter((a) => cached[a.id] === undefined);
  if (missing.length > 0) {
    const res = await embedTexts(settings, missing.map((a) => a.title));
    if (!res.ok) return null;
    if (res.value.costUsd > 0) await recordUsage(res.value.costUsd);
    const fresh = new Map<string, readonly number[]>();
    missing.forEach((a, i) => {
      const v = res.value.vectors[i];
      if (v) fresh.set(a.id, v);
    });
    await writeEntries(fresh);
    for (const [id, v] of fresh) cached[id] = [...v];
  }
  return articles.map((a) => cached[a.id] ?? []);
}

export type ClusterMode = 'semantic' | 'lexical';

export interface SmartClusters {
  readonly clusters: readonly StoryCluster[];
  readonly mode: ClusterMode;
}

/**
 * Cluster semantically when the configured provider has an embeddings API and
 * the budget allows; otherwise (or on any failure) lexically. The budget check
 * here must never surface an error — a capped user still gets their feed.
 */
export async function clusterSmart(
  articles: readonly Article[],
  settings: ProviderSettings | null,
): Promise<SmartClusters> {
  if (articles.length === 0) return { clusters: [], mode: 'lexical' };
  if (settings && embeddingsSupported(settings.provider)) {
    const budget = await checkBudget();
    if (budget.ok) {
      const vectors = await vectorsFor(articles, settings);
      if (vectors) {
        return { clusters: clusterArticlesByVectors(articles, vectors), mode: 'semantic' };
      }
      log.warn('embeddings failed; falling back to lexical clustering', {
        provider: settings.provider,
      });
    }
  }
  return { clusters: clusterArticles(articles), mode: 'lexical' };
}
