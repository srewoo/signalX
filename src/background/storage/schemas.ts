import { z } from 'zod';
import { COUNTRY_CODES, DEFAULT_PREFS, MAX_FOLLOWED_TOPICS, MAX_MUTED } from '../../shared/contracts';

export const countrySchema = z.enum(COUNTRY_CODES);
export const profileSchema = z.enum(['general', 'tech-news', 'tech-blog', 'ai-creator', 'finance-news']);

/** Zod schemas validating everything we read back out of chrome.storage. */

export const providerIdSchema = z.enum(['anthropic', 'openai', 'gemini', 'openrouter', 'ollama', 'nano']);

export const encryptedSchema = z.object({
  iv: z.string().min(1),
  data: z.string().min(1),
});

export const storedProviderSchema = z.object({
  provider: providerIdSchema,
  apiKey: encryptedSchema,
  model: z.string().min(1),
  keyStorage: z.enum(['persistent', 'session']).optional(),
});

/** Ollama and Chrome's built-in Nano are keyless: provider+model only, no
 * encrypted key payload. */
export const storedKeylessProviderSchema = z.object({
  provider: z.enum(['ollama', 'nano']),
  model: z.string().min(1),
});

export const customFeedSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  url: z.string().url(),
});

export const monthlyUsageSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  totalUsd: z.number().min(0),
  requests: z.number().int().min(0),
});

// New preference fields default so prefs stored by older versions still parse.
export const preferencesSchema = z.object({
  country: countrySchema,
  defaultSummaryType: z.enum(['short', 'detailed', 'keyfacts']),
  theme: z.enum(['auto', 'light', 'dark']),
  monthlyBudgetUsd: z.number().min(0).default(0),
  summaryLanguage: z.string().min(1).default('auto'),
  followedTopics: z.array(z.string()).max(MAX_FOLLOWED_TOPICS).readonly().default([]),
  digestEnabled: z.boolean().default(false),
  summaryProfile: profileSchema.or(z.literal('auto')).default('auto'),
  mutedOutlets: z.array(z.string()).max(MAX_MUTED).readonly().default([]),
  mutedTopics: z.array(z.string()).max(MAX_MUTED).readonly().default([]),
  hideRead: z.boolean().default(DEFAULT_PREFS.hideRead),
  briefingEnabled: z.boolean().default(DEFAULT_PREFS.briefingEnabled),
  briefingHour: z.number().int().min(0).max(23).default(DEFAULT_PREFS.briefingHour),
});

export const folderSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
});

export const articleSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string(),
  sourceId: z.string(),
  sourceName: z.string(),
  publishedAt: z.string(),
  snippet: z.string().optional(),
});

export const clusterSchema = z.object({
  id: z.string(),
  headline: z.string(),
  articles: z.array(articleSchema),
  newestAt: z.string(),
});

export const citedSourceSchema = z.object({
  title: z.string(),
  url: z.string(),
  sourceName: z.string(),
});

const summarySectionsSchema = z.object({
  whatHappened: z.string(),
  keyEvents: z.array(z.string()).readonly(),
  importantQuotes: z.array(z.string()).readonly(),
  whatHappensNext: z.string(),
  keyFacts: z.array(z.string()).readonly().optional(),
  importance: z.number().optional(),
  importanceReason: z.string().optional(),
});

const summarySchema = z.object({
  clusterId: z.string(),
  type: z.enum(['short', 'detailed', 'keyfacts']),
  sections: summarySectionsSchema,
  profile: profileSchema.optional(),
  sources: z.array(citedSourceSchema).readonly().optional(),
  model: z.string(),
  latencyMs: z.number(),
  estCostUsd: z.number(),
  cached: z.boolean(),
  generatedAt: z.string(),
});

export const savedItemSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('article'),
    id: z.string().min(1),
    folderId: z.string().min(1),
    savedAt: z.string(),
    article: articleSchema,
  }),
  z.object({
    kind: z.literal('summary'),
    id: z.string().min(1),
    folderId: z.string().min(1),
    savedAt: z.string(),
    headline: z.string(),
    summary: summarySchema,
  }),
]);

export const cachedSummarySchema = summarySchema;

export const feedbackReasonSchema = z.enum(['too-long', 'missing-detail', 'inaccurate']);

export const feedbackEntrySchema = z.object({
  clusterId: z.string(),
  target: z.enum(['summary', 'comparison']),
  // Present for 'summary' feedback, absent for 'comparison'.
  summaryType: z.enum(['short', 'detailed', 'keyfacts']).optional(),
  verdict: z.enum(['up', 'down']),
  reason: feedbackReasonSchema.optional(),
  at: z.string(),
});
