import type {
  OverviewMode,
  ProviderSettings,
  Result,
  SourceComparison,
  StoryCluster,
  Summary,
  SummarySections,
  SummaryType,
} from '../../shared/contracts';
import { cleanCitations, stripCitations } from '../../shared/citations';
import { appError, err, ok } from '../result';
import { stableHash } from '../hash';
import { reserveBudget } from './budget';
import { fetchClusterBodies } from '../extract/index';
import { getPrefs } from '../storage/settings';
import { feedbackStats } from '../storage/feedback';
import { recordUsage } from '../storage/usage';
import { streamWithRetry } from './client';
import { bestCostUsd, costFromTokens, estTokens } from './cost';
import {
  parseComparison,
  parseSummarySections,
  progressiveWhatHappened,
  stripJsonScaffolding,
} from './parse';
import { buildComparePrompt, buildOverviewPrompt, buildSummaryPrompt } from './prompts';
import { limitsFor } from './articles';
import { comparisonCache } from './sessionCache';
import { readOverviewCache, writeOverviewCache } from './overviewCache';
import { resolveProfile } from './profiles';
import { readSummaryCache, writeSummaryCache } from './summaryCache';

// Detailed needs real headroom (~300–450 words across sections) so it isn't
// truncated mid-JSON; short/keyfacts stay tight.
const SUMMARY_MAX_TOKENS: Record<SummaryType, number> = {
  short: 700,
  detailed: 1800,
  keyfacts: 1000,
};
const COMPARE_MAX_TOKENS = 1400;
const OVERVIEW_MAX_TOKENS: Record<OverviewMode, number> = { landscape: 300, latest: 300, briefing: 600 };

/** Drop citations that point at no article; the importance note never carries any. */
function withCleanCitations(s: SummarySections, count: number): SummarySections {
  // One article: the prompt asks for no citations, so any number is noise.
  const clean = (t: string): string => (count > 1 ? cleanCitations(t, count) : stripCitations(t));
  return {
    ...s,
    whatHappened: clean(s.whatHappened),
    keyEvents: s.keyEvents.map(clean),
    importantQuotes: s.importantQuotes.map(clean),
    whatHappensNext: clean(s.whatHappensNext),
    ...(s.keyFacts ? { keyFacts: s.keyFacts.map(clean) } : {}),
    ...(s.importanceReason ? { importanceReason: stripCitations(s.importanceReason) } : {}),
  };
}

/** Callback for live "whatHappened" progress during summary streaming. */
export type WhatHappenedListener = (text: string) => void;

/**
 * Generate a summary (cache-first). On a stream, emits progressive
 * "whatHappened" text via onWhatHappened. Returns a fully parsed Summary.
 */
export async function generateSummary(
  cluster: StoryCluster,
  type: SummaryType,
  settings: ProviderSettings,
  onWhatHappened: WhatHappenedListener,
  signal?: AbortSignal,
  fresh = false,
): Promise<Result<Summary>> {
  // Prefs (and thus the output language) must be resolved BEFORE the cache read:
  // language is part of the cache key, so a summary generated in English must
  // not satisfy a later request for the same cluster in Hindi.
  const prefs = await getPrefs();
  const cached = fresh ? null : await readSummaryCache(
    cluster.id, type, settings.provider, settings.model, prefs.summaryLanguage, prefs.summaryProfile,
  );
  if (cached) {
    onWhatHappened(cached.sections.whatHappened);
    return ok(cached);
  }

  // Deep summaries: full-article excerpts when the optional permission is
  // granted; an empty map degrades to the snippet-only prompt.
  const [bodies, ratings] = await Promise.all([fetchClusterBodies(cluster), feedbackStats()]);
  const profile = resolveProfile(cluster, prefs.summaryProfile);
  const { system, user, sources } = buildSummaryPrompt(cluster, type, {
    bodies,
    adjustments: ratings.adjustments,
    profile,
    language: prefs.summaryLanguage,
    limits: limitsFor(settings.provider),
  });

  const maxTokens = SUMMARY_MAX_TOKENS[type];
  const estUsd = costFromTokens(settings.provider, settings.model, estTokens(system + user), maxTokens);
  const reservation = await reserveBudget(estUsd);
  if (!reservation.ok) return err(reservation.error);

  const started = Date.now();
  let raw = '';
  let lastEmitted = '';
  try {
    const res = await streamWithRetry(
      settings,
      system,
      user,
      maxTokens,
      (chunk) => {
        raw += chunk;
        const wh = progressiveWhatHappened(raw);
        if (wh && wh !== lastEmitted) {
          lastEmitted = wh;
          onWhatHappened(wh);
        }
      },
      signal,
      () => {
        // Retry starting fresh: drop the failed attempt's partial so the
        // progressive parser doesn't read two concatenated JSON responses.
        raw = '';
        lastEmitted = '';
      },
    );
    if (!res.ok) return err(res.error);

    // Aborted by the user mid-stream: never cache a truncated/partial summary.
    // The caller (stream.ts) drops this result without posting, so the message
    // is a guard-rail only and never reaches the user.
    if (signal?.aborted) return err(appError('INTERNAL', 'Cancelled.'));

    const sections: SummarySections = withCleanCitations(parseSummarySections(res.value.text), sources.length);
    if (sections.whatHappened && sections.whatHappened !== lastEmitted) {
      onWhatHappened(sections.whatHappened);
    }
    const summary: Summary = {
      clusterId: cluster.id,
      type,
      sections,
      profile: profile.id,
      sources,
      model: settings.model,
      latencyMs: Date.now() - started,
      estCostUsd: bestCostUsd(settings.provider, settings.model, system + user, res.value.text, res.value.usage),
      cached: false,
      generatedAt: new Date().toISOString(),
    };
    await recordUsage(summary.estCostUsd);
    await writeSummaryCache(summary, settings.provider, prefs.summaryLanguage, prefs.summaryProfile);
    return ok(summary);
  } finally {
    reservation.value.release();
  }
}

export interface OverviewResult {
  readonly overview: string;
  readonly model: string;
  readonly estCostUsd: number;
  readonly cached: boolean;
  readonly clustersUsed: number;
}

/**
 * Generate a plain-prose AI overview of the news landscape for a query, given
 * the resolved clusters. Cache-first (1h, keyed query+model). Non-streamed:
 * reuses streamWithRetry, which accumulates deltas into full text. Output is
 * defensively stripped of any JSON scaffolding before returning.
 */
export async function generateOverview(
  query: string,
  clusters: readonly StoryCluster[],
  settings: ProviderSettings,
  mode: OverviewMode = 'landscape',
): Promise<Result<OverviewResult>> {
  // Language is part of the cache key (see summary path) — resolve prefs first.
  const prefs = await getPrefs();
  // These modes are about a specific batch of clusters, so the batch is part of
  // the key: a fresh batch within the 1h TTL must not get the previous brief.
  const cacheQuery = mode !== 'landscape'
    ? `${query}::${mode}::${stableHash(clusters.map((c) => c.id).sort().join(','))}`
    : query;
  const limits = limitsFor(settings.provider);
  const clustersUsed = Math.min(clusters.length, limits.maxClusters);
  const cached = await readOverviewCache(cacheQuery, settings.model, prefs.summaryLanguage);
  if (cached) {
    return ok({ overview: cached.overview, model: cached.model, estCostUsd: 0, cached: true, clustersUsed });
  }

  const { system, user } = buildOverviewPrompt(query, clusters, {
    language: prefs.summaryLanguage,
    limits,
    mode,
  });
  const estUsd = costFromTokens(settings.provider, settings.model, estTokens(system + user), OVERVIEW_MAX_TOKENS[mode]);
  const reservation = await reserveBudget(estUsd);
  if (!reservation.ok) return err(reservation.error);

  try {
    const res = await streamWithRetry(settings, system, user, OVERVIEW_MAX_TOKENS[mode], () => {
      /* overview is not streamed to the UI */
    });
    if (!res.ok) return err(res.error);

    const overview = stripJsonScaffolding(res.value.text).trim();
    if (!overview) {
      return err(appError('PROVIDER_ERROR', 'The model returned an empty overview. Try again.'));
    }
    const estCostUsd = bestCostUsd(settings.provider, settings.model, system + user, res.value.text, res.value.usage);
    await recordUsage(estCostUsd);
    await writeOverviewCache(cacheQuery, settings.model, prefs.summaryLanguage, overview);
    return ok({ overview, model: settings.model, estCostUsd, cached: false, clustersUsed });
  } finally {
    reservation.value.release();
  }
}

/** Generate a source comparison (non-streamed; returns parsed result). */
export async function generateComparison(
  cluster: StoryCluster,
  settings: ProviderSettings,
): Promise<Result<SourceComparison>> {
  const prefs = await getPrefs();
  const cacheKey = { clusterId: cluster.id, provider: settings.provider, model: settings.model, language: prefs.summaryLanguage };
  const cached = await comparisonCache.read(cacheKey);
  if (cached) return ok(cached);

  const bodies = await fetchClusterBodies(cluster);
  const { system, user, sources } = buildComparePrompt(cluster, {
    bodies,
    language: prefs.summaryLanguage,
    limits: limitsFor(settings.provider),
  });
  const estUsd = costFromTokens(settings.provider, settings.model, estTokens(system + user), COMPARE_MAX_TOKENS);
  const reservation = await reserveBudget(estUsd);
  if (!reservation.ok) return err(reservation.error);

  try {
    const res = await streamWithRetry(settings, system, user, COMPARE_MAX_TOKENS, () => {
      /* comparison is not streamed to the UI */
    });
    if (!res.ok) return err(res.error);
    await recordUsage(
      bestCostUsd(settings.provider, settings.model, system + user, res.value.text, res.value.usage),
    );
    const parsed = parseComparison(res.value.text, cluster.id);
    const comparison: SourceComparison = {
      ...parsed,
      commonFacts: parsed.commonFacts.map((f) => cleanCitations(f, sources.length)),
      perspectives: parsed.perspectives.map((p) => ({ ...p, perspective: stripCitations(p.perspective) })),
      coverageDifferences: cleanCitations(parsed.coverageDifferences, sources.length),
      sources,
    };
    await comparisonCache.write(cacheKey, comparison);
    return ok(comparison);
  } finally {
    reservation.value.release();
  }
}
