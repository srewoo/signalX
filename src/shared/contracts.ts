/**
 * SignalX shared contracts — single source of truth between panel (UI) and
 * background (service worker). Both sides import ONLY from src/shared/*.
 * Owned by the architect; dev agents must not redefine these shapes.
 */

// ───────────────────────── Domain ─────────────────────────

/**
 * Every supported edition. The runtime validators are built from this list, so
 * a country offered in the UI can never be rejected by the background.
 */
export const COUNTRY_CODES = [
  'IN', 'US', 'GB', 'AU', 'SG', 'AE', 'CA', 'IE', 'DE', 'FR', 'JP', 'BR', 'ZA', 'GLOBAL',
] as const;

export type CountryCode = (typeof COUNTRY_CODES)[number];

export type Category =
  | 'top'
  | 'tech'
  | 'business'
  | 'finance'
  | 'politics'
  | 'sports'
  | 'world';

export interface Article {
  readonly id: string; // stable hash of url
  readonly title: string;
  readonly url: string;
  readonly sourceId: string; // e.g. 'bbc', 'reuters', 'toi'
  readonly sourceName: string; // display name
  readonly publishedAt: string; // ISO 8601
  readonly snippet?: string;
}

/** Articles about the same story, grouped for summarize/compare. */
export interface StoryCluster {
  readonly id: string;
  readonly headline: string; // representative title
  readonly articles: readonly Article[];
  readonly newestAt: string; // ISO 8601
}

export type SummaryType = 'short' | 'detailed' | 'keyfacts';

/** Editorial profile applied to a summary (see background/llm/profiles.ts). */
export type ProfileId = 'general' | 'tech-news' | 'tech-blog' | 'ai-creator' | 'finance-news';

/**
 * 'latest' = "what's new" brief over just-arrived clusters (Situation view);
 * 'briefing' = the day's main stories (Briefing view).
 */
export type OverviewMode = 'landscape' | 'latest' | 'briefing';

/**
 * An article the model was shown. AI text cites these as [1], [2]... where the
 * number is the 1-based position in the list. Stored with the result so saved
 * summaries keep working links after the feed has moved on.
 */
export interface CitedSource {
  readonly title: string;
  readonly url: string;
  readonly sourceName: string;
}

export interface SummarySections {
  readonly whatHappened: string;
  readonly keyEvents: readonly string[];
  readonly importantQuotes: readonly string[];
  readonly whatHappensNext: string;
  /** keyfacts type only */
  readonly keyFacts?: readonly string[];
  /** 0–10 importance under the profile's rubric; absent when the model omits it. */
  readonly importance?: number;
  readonly importanceReason?: string;
}

export interface Summary {
  readonly clusterId: string;
  readonly type: SummaryType;
  readonly sections: SummarySections;
  /** Profile that shaped this summary; absent on summaries saved before profiles. */
  readonly profile?: ProfileId;
  /** What [n] markers in `sections` refer to; absent on summaries saved before citations. */
  readonly sources?: readonly CitedSource[];
  readonly model: string;
  readonly latencyMs: number;
  readonly estCostUsd: number;
  readonly cached: boolean;
  readonly generatedAt: string;
}

/** Setup-step recommendation; feedIds index shared/recommendedFeeds.ts. */
export interface SetupPlan {
  readonly feedIds: readonly string[];
  readonly followedTopics: readonly string[];
  readonly summaryProfile: ProfileId | 'auto';
  /** false = keyless keyword match (no AI configured, or the AI call failed). */
  readonly usedAi: boolean;
}

/** Providers with hosted web search (grounded research). Nano/Ollama have none. */
export const RESEARCH_PROVIDERS: readonly ProviderId[] = ['anthropic', 'openai', 'gemini', 'openrouter'];

export interface ResearchSource {
  readonly title: string;
  readonly url: string; // https only
}

/** Opt-in grounded web research for a story (see background/llm/research.ts). */
export interface Research {
  readonly clusterId: string;
  readonly background: string;
  readonly sources: readonly ResearchSource[];
  readonly model: string;
  readonly estCostUsd: number;
  readonly cached: boolean;
}

export interface SourceComparison {
  readonly clusterId: string;
  readonly commonFacts: readonly string[];
  readonly perspectives: readonly { sourceName: string; perspective: string }[];
  readonly coverageDifferences: string;
  /** What [n] markers refer to. */
  readonly sources?: readonly CitedSource[];
}

/** The day's main stories plus the biggest one per followed topic. */
export interface Briefing {
  readonly stories: readonly StoryCluster[];
  readonly topics: readonly { readonly topic: string; readonly story: StoryCluster }[];
}

// ───────────────────────── BYOK ─────────────────────────

export type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'openrouter' | 'ollama' | 'nano';

/** Providers that run on the user's own machine: keyless and free. */
export const KEYLESS_PROVIDERS: readonly ProviderId[] = ['ollama', 'nano'];

export function isKeylessProvider(id: ProviderId): boolean {
  return KEYLESS_PROVIDERS.includes(id);
}

/**
 * Where the (encrypted) API key is persisted. 'persistent' = storage.local
 * (survives restarts). 'session' = storage.session (cleared when the browser
 * exits — for users who don't want the key at rest on disk).
 */
export type KeyStorage = 'persistent' | 'session';

export interface ProviderSettings {
  readonly provider: ProviderId;
  readonly apiKey: string; // stored encrypted, never synced. Empty for keyless providers (ollama, nano).
  readonly model: string;
  /** Defaults to 'persistent' when absent (back-compat with stored settings). */
  readonly keyStorage?: KeyStorage;
}

/**
 * Provider config exposed to the panel. Deliberately omits the API key — the
 * decrypted key never crosses the message boundary into the UI/DOM; it stays
 * resident in the background service worker. `hasKey` lets the settings screen
 * show "key set/verified" without holding the secret.
 */
export interface ProviderPublic {
  readonly provider: ProviderId;
  readonly model: string;
  readonly hasKey: boolean;
  readonly keyStorage: KeyStorage;
}

export interface Preferences {
  readonly country: CountryCode;
  readonly defaultSummaryType: SummaryType;
  readonly theme: 'auto' | 'light' | 'dark';
  /** Monthly AI spend cap in USD; 0 = unlimited. */
  readonly monthlyBudgetUsd: number;
  /** BCP-47-ish display language for AI output; 'auto' = English. */
  readonly summaryLanguage: string;
  /** Followed topics shown in the Following view (cap 10). */
  readonly followedTopics: readonly string[];
  /** 6-hourly background digest notifications for followed topics. */
  readonly digestEnabled: boolean;
  /** Editorial profile for summaries; 'auto' matches one per story. */
  readonly summaryProfile: ProfileId | 'auto';
  /** Outlet display names removed from every list. */
  readonly mutedOutlets: readonly string[];
  /** Words or phrases; stories about them are hidden. */
  readonly mutedTopics: readonly string[];
  /** Leave stories the reader has opened out of the feed. */
  readonly hideRead: boolean;
  /** Daily briefing notification at `briefingHour` (0-23, local time). */
  readonly briefingEnabled: boolean;
  readonly briefingHour: number;
}

export const MAX_FOLLOWED_TOPICS = 10;
export const MAX_MUTED = 50;

// ───────────────────────── Ratings ─────────────────────────

export type FeedbackReason = 'too-long' | 'missing-detail' | 'inaccurate';

export interface FeedbackStats {
  readonly up: number;
  readonly down: number;
  /** Complaints repeated often enough to change how new summaries are written. */
  readonly adjustments: readonly FeedbackReason[];
}

// ───────────────────────── Custom feeds ─────────────────────────

/** A user-added RSS/Atom feed; participates in the `top` category and search. */
export interface CustomFeed {
  readonly id: string;
  readonly name: string;
  readonly url: string;
}

// ───────────────────────── Source health ─────────────────────────

export interface SourceHealthEntry {
  readonly sourceId: string;
  readonly consecutiveFailures: number;
  readonly lastOkAt: string | null;
}

// ───────────────────────── Usage / spend ─────────────────────────

export interface MonthlyUsage {
  readonly month: string; // 'YYYY-MM'
  readonly totalUsd: number;
  readonly requests: number;
}

// ───────────────────────── Bookmarks ─────────────────────────

export interface Folder {
  readonly id: string;
  readonly name: string;
}

export type SavedItem =
  | { readonly kind: 'article'; readonly id: string; readonly folderId: string; readonly savedAt: string; readonly article: Article }
  | { readonly kind: 'summary'; readonly id: string; readonly folderId: string; readonly savedAt: string; readonly headline: string; readonly summary: Summary };

/** Backup file for saved items (Saved > Export). */
export interface SavedLibrary {
  readonly app: 'signalx';
  readonly version: 1;
  readonly exportedAt: string;
  readonly folders: readonly Folder[];
  readonly items: readonly SavedItem[];
}

// ───────────────────────── Errors ─────────────────────────

export type AppErrorCode =
  | 'RATE_LIMITED' // 429 — retryable, includes retryAfterSec
  | 'INVALID_KEY' // 401/403
  | 'BILLING' // provider out of credits
  | 'TIMEOUT'
  | 'PROVIDER_ERROR' // 5xx
  | 'OFFLINE'
  | 'NO_KEY' // AI action attempted in keyless mode
  | 'BUDGET_EXCEEDED' // monthly spend cap reached — user-configured, not retryable
  | 'FEED_UNAVAILABLE'
  | 'INTERNAL';

export interface AppError {
  readonly code: AppErrorCode;
  readonly message: string; // safe, user-facing; never raw provider payloads
  readonly retryAfterSec?: number;
}

export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: AppError };

export const DEFAULT_PREFS: Preferences = {
  country: 'IN',
  defaultSummaryType: 'short',
  theme: 'auto',
  monthlyBudgetUsd: 0,
  summaryLanguage: 'auto',
  followedTopics: [],
  digestEnabled: false,
  summaryProfile: 'auto',
  mutedOutlets: [],
  mutedTopics: [],
  hideRead: false,
  briefingEnabled: false,
  briefingHour: 8,
};

export * from './protocol';
