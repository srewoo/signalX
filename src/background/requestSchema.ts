import { z } from 'zod';
import { MAX_FOLLOWED_TOPICS, MAX_MUTED, type Request, type StreamStart } from '../shared/contracts';
import {
  clusterSchema,
  countrySchema as country,
  feedbackReasonSchema,
  folderSchema,
  profileSchema,
  providerIdSchema as providerId,
  savedItemSchema,
} from './storage/schemas';

/** Runtime validation of incoming messages from the panel before dispatch. */

const category = z.enum(['top', 'tech', 'business', 'finance', 'politics', 'sports', 'world']);
const summaryType = z.enum(['short', 'detailed', 'keyfacts']);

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
  followedTopics: z.array(z.string().min(1).max(80)).max(MAX_FOLLOWED_TOPICS),
  digestEnabled: z.boolean(),
  summaryProfile: profileSchema.or(z.literal('auto')),
  mutedOutlets: z.array(z.string().min(1).max(80)).max(MAX_MUTED),
  mutedTopics: z.array(z.string().min(1).max(80)).max(MAX_MUTED),
  hideRead: z.boolean(),
  briefingEnabled: z.boolean(),
  briefingHour: z.number().int().min(0).max(23),
});

// Same shapes as storage, so nothing a summary carries is stripped on save.
const cluster = clusterSchema;

/** Backup files come from disk, so every field and the overall size is bounded. */
const savedLibrary = z.object({
  app: z.literal('signalx'),
  version: z.literal(1),
  exportedAt: z.string(),
  folders: z.array(folderSchema).max(500),
  items: z.array(savedItemSchema).max(5000),
});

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
  fresh: z.boolean().optional(),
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
  z.object({ type: z.literal('settings/removeProvider') }),
  z.object({ type: z.literal('settings/testKey'), settings: providerSettings }),
  z.object({ type: z.literal('settings/listModels'), settings: providerSettings }),
  z.object({ type: z.literal('settings/getPrefs') }),
  z.object({ type: z.literal('settings/patchPrefs'), patch: preferences.partial().strict() }),
  z.object({ type: z.literal('bookmarks/listFolders') }),
  z.object({ type: z.literal('bookmarks/createFolder'), name: z.string().min(1) }),
  z.object({ type: z.literal('bookmarks/save'), item: savedItemSchema }),
  z.object({ type: z.literal('bookmarks/list'), folderId: z.string().optional() }),
  z.object({ type: z.literal('bookmarks/remove'), id: z.string().min(1) }),
  z.object({ type: z.literal('bookmarks/removeFolder'), folderId: z.string().min(1) }),
  z.object({
    type: z.literal('search/overview'),
    query: z.string().min(1),
    clusterIds: z.array(z.string()),
    mode: z.enum(['landscape', 'latest', 'briefing']).optional(),
  }),
  z.object({
    type: z.literal('feedback/submit'),
    clusterId: z.string(),
    target: z.enum(['summary', 'comparison']),
    summaryType: summaryType.optional(),
    verdict: z.enum(['up', 'down']),
    reason: feedbackReasonSchema.optional(),
  }),
  z.object({ type: z.literal('feedback/stats') }),
  z.object({ type: z.literal('feedback/clear') }),
  z.object({ type: z.literal('bookmarks/export') }),
  z.object({ type: z.literal('bookmarks/import'), library: savedLibrary }),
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
  z.object({ type: z.literal('sources/roster'), country }),
  z.object({ type: z.literal('page/read') }),
  z.object({ type: z.literal('reading/list') }),
  z.object({ type: z.literal('reading/mark'), articleIds: z.array(z.string().min(1)).max(500) }),
  z.object({ type: z.literal('briefing/get'), country }),
  z.object({ type: z.literal('briefing/takePending') }),
  z.object({ type: z.literal('nano/status') }),
]) as z.ZodType<Request>;
