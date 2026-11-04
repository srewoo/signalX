import { z } from 'zod';
import type { Request, StreamStart } from '../shared/contracts';

/** Runtime validation of incoming messages from the panel before dispatch. */

const country = z.enum(['IN', 'US', 'GB', 'AU', 'SG', 'AE', 'GLOBAL']);
const category = z.enum(['top', 'tech', 'business', 'finance', 'politics', 'sports', 'world']);
const summaryType = z.enum(['short', 'detailed', 'keyfacts']);
const providerId = z.enum(['anthropic', 'openai', 'gemini', 'openrouter', 'ollama', 'nano']);

const providerSettings = z.object({
  provider: providerId,
  // Empty allowed: the masked settings UI sends no key for model-only updates
  // and stored-key model listing; handlers resolve the stored key server-side.
  // Ollama and Nano are local and keyless - empty is their normal state.
  apiKey: z.string(),
  model: z.string().min(1),
  keyStorage: z.enum(['persistent', 'session']).optional(),
});

const preferences = z.object({
  country,
  defaultSummaryType: summaryType,
  theme: z.enum(['auto', 'light', 'dark']),
  monthlyBudgetUsd: z.number().min(0).max(10_000),
  summaryLanguage: z.string().min(1).max(40),
  followedTopics: z.array(z.string().min(1).max(80)).max(10),
  digestEnabled: z.boolean(),
  summaryProfile: z.enum(['auto', 'general', 'tech-news', 'tech-blog', 'ai-creator', 'finance-news']),
});

const article = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string(),
  sourceId: z.string(),
  sourceName: z.string(),
  publishedAt: z.string(),
  snippet: z.string().optional(),
});

const cluster = z.object({
  id: z.string(),
  headline: z.string(),
  articles: z.array(article),
  newestAt: z.string(),
});

const summarySections = z.object({
  whatHappened: z.string(),
  keyEvents: z.array(z.string()),
  importantQuotes: z.array(z.string()),
  whatHappensNext: z.string(),
  keyFacts: z.array(z.string()).optional(),
});

const summary = z.object({
  clusterId: z.string(),
  type: summaryType,
  sections: summarySections,
  model: z.string(),
  latencyMs: z.number(),
  estCostUsd: z.number(),
  cached: z.boolean(),
  generatedAt: z.string(),
});

const savedItem = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('article'),
    id: z.string().min(1),
    folderId: z.string().min(1),
    savedAt: z.string(),
    article,
  }),
  z.object({
    kind: z.literal('summary'),
    id: z.string().min(1),
    folderId: z.string().min(1),
    savedAt: z.string(),
    headline: z.string(),
    summary,
  }),
]);

/**
 * Validates the StreamStart message on the summary-stream port. The port path
 * bypasses the sendMessage requestSchema, so validate here too — in particular
 * the optional `cluster` fallback, which the background otherwise trusts.
 */
export const streamStartSchema: z.ZodType<StreamStart> = z.object({
  type: z.literal('stream/start'),
  clusterId: z.string(),
  summaryType,
  cluster: cluster.optional(),
}) as z.ZodType<StreamStart>;

export const requestSchema: z.ZodType<Request> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('feed/get'), country, category }),
  z.object({ type: z.literal('feed/trending'), country }),
  z.object({ type: z.literal('search/query'), query: z.string(), country }),
  z.object({ type: z.literal('summary/get'), clusterId: z.string(), summaryType }),
  z.object({ type: z.literal('compare/get'), clusterId: z.string(), cluster: cluster.optional() }),
  z.object({ type: z.literal('research/get'), clusterId: z.string(), cluster: cluster.optional() }),
  z.object({ type: z.literal('setup/recommend'), interests: z.string().trim().min(2).max(500) }),
  z.object({ type: z.literal('settings/getProvider') }),
  z.object({ type: z.literal('settings/setProvider'), settings: providerSettings }),
  z.object({ type: z.literal('settings/testKey'), settings: providerSettings }),
  z.object({ type: z.literal('settings/listModels'), settings: providerSettings }),
  z.object({ type: z.literal('settings/getPrefs') }),
  z.object({ type: z.literal('settings/patchPrefs'), patch: preferences.partial().strict() }),
  z.object({ type: z.literal('bookmarks/listFolders') }),
  z.object({ type: z.literal('bookmarks/createFolder'), name: z.string().min(1) }),
  z.object({ type: z.literal('bookmarks/save'), item: savedItem }),
  z.object({ type: z.literal('bookmarks/list'), folderId: z.string().optional() }),
  z.object({ type: z.literal('bookmarks/remove'), id: z.string().min(1) }),
  z.object({ type: z.literal('bookmarks/removeFolder'), folderId: z.string().min(1) }),
  z.object({
    type: z.literal('search/overview'),
    query: z.string().min(1),
    clusterIds: z.array(z.string()),
    mode: z.enum(['landscape', 'latest']).optional(),
  }),
  z.object({
    type: z.literal('feedback/submit'),
    clusterId: z.string(),
    target: z.enum(['summary', 'comparison']),
    summaryType: summaryType.optional(),
    verdict: z.enum(['up', 'down']),
  }),
  z.object({ type: z.literal('tabs/openSources'), urls: z.array(z.string()) }),
  z.object({ type: z.literal('usage/get') }),
  z.object({ type: z.literal('sources/listCustom') }),
  z.object({
    type: z.literal('sources/addCustom'),
    url: z.string().url().startsWith('https://'),
    name: z.string().min(1).max(60),
  }),
  z.object({ type: z.literal('sources/removeCustom'), id: z.string().min(1) }),
  z.object({ type: z.literal('sources/health') }),
  z.object({ type: z.literal('nano/status') }),
]) as z.ZodType<Request>;
