/**
 * SignalX shared contracts — single source of truth between panel (UI) and
 * background (service worker). Both sides import ONLY from src/shared/*.
 * Owned by the architect; dev agents must not redefine these shapes.
 */

// ───────────────────────── Domain ─────────────────────────

export type CountryCode =
  | 'IN'
  | 'US'
  | 'GB'
  | 'AU'
  | 'SG'
  | 'AE'
  | 'CA'
  | 'IE'
  | 'DE'
  | 'FR'
  | 'JP'
  | 'BR'
  | 'ZA'
  | 'GLOBAL';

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

/** 'latest' = "what's new" brief over just-arrived clusters (Situation view). */
export type OverviewMode = 'landscape' | 'latest';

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

// ───────────────────────── Messaging protocol ─────────────────────────
// Panel → background via chrome.runtime.sendMessage(req): Promise<Result<T>>.
// Streaming uses a chrome.runtime.Port named 'summary-stream'.

export type Request =
  | { readonly type: 'feed/get'; readonly country: CountryCode; readonly category: Category }
  | { readonly type: 'feed/trending'; readonly country: CountryCode }
  | { readonly type: 'search/query'; readonly query: string; readonly country: CountryCode }
  | { readonly type: 'summary/get'; readonly clusterId: string; readonly summaryType: SummaryType } // cached only
  // `cluster` is the panel's currently-displayed cluster, sent so the
  // background can resolve it even if it has been evicted from the session
  // index. clusterId remains the source of truth; the payload is a fallback.
  | { readonly type: 'compare/get'; readonly clusterId: string; readonly cluster?: StoryCluster }
  | { readonly type: 'research/get'; readonly clusterId: string; readonly cluster?: StoryCluster }
  | { readonly type: 'setup/recommend'; readonly interests: string }
  | { readonly type: 'settings/getProvider' }
  | { readonly type: 'settings/setProvider'; readonly settings: ProviderSettings }
  | { readonly type: 'settings/testKey'; readonly settings: ProviderSettings }
  | { readonly type: 'settings/listModels'; readonly settings: ProviderSettings }
  | { readonly type: 'settings/getPrefs' }
  /** Partial update merged into the STORED prefs in the background (never a stale full copy). */
  | { readonly type: 'settings/patchPrefs'; readonly patch: Partial<Preferences> }
  | { readonly type: 'bookmarks/listFolders' }
  | { readonly type: 'bookmarks/createFolder'; readonly name: string }
  | { readonly type: 'bookmarks/save'; readonly item: SavedItem }
  | { readonly type: 'bookmarks/list'; readonly folderId?: string }
  | { readonly type: 'bookmarks/remove'; readonly id: string }
  | { readonly type: 'bookmarks/removeFolder'; readonly folderId: string }
  | { readonly type: 'search/overview'; readonly query: string; readonly clusterIds: readonly string[]; readonly mode?: OverviewMode }
  | { readonly type: 'feedback/submit'; readonly clusterId: string; readonly target: 'summary' | 'comparison'; readonly summaryType?: SummaryType; readonly verdict: 'up' | 'down' }
  | { readonly type: 'tabs/openSources'; readonly urls: readonly string[] }
  | { readonly type: 'usage/get' }
  | { readonly type: 'sources/listCustom' }
  | { readonly type: 'sources/addCustom'; readonly url: string; readonly name: string }
  | { readonly type: 'sources/removeCustom'; readonly id: string }
  | { readonly type: 'sources/health' }
  | { readonly type: 'nano/status' };

export interface ResponseMap {
  'feed/get': { clusters: readonly StoryCluster[]; fetchedAt: string; fromCache: boolean };
  'feed/trending': { topics: readonly string[] };
  'search/query': { clusters: readonly StoryCluster[]; totalArticles: number };
  /** AI overview of search results (key-gated; NO_KEY error in keyless mode). Cached per query+model 1h.
   *  clustersUsed: how many of the given clusters fit the provider's prompt budget. */
  'search/overview': { overview: string; model: string; estCostUsd: number; cached: boolean; clustersUsed: number };
  'summary/get': Summary | null;
  'compare/get': SourceComparison;
  'research/get': Research;
  'setup/recommend': SetupPlan;
  'settings/getProvider': ProviderPublic | null;
  'settings/setProvider': void;
  'settings/testKey': { valid: boolean };
  /** Live model list from the provider's /models API; 'fallback' = static catalog (API unreachable). */
  'settings/listModels': { models: readonly { id: string; label: string }[]; source: 'live' | 'fallback' };
  'settings/getPrefs': Preferences;
  'settings/patchPrefs': Preferences;
  'bookmarks/listFolders': readonly Folder[];
  'bookmarks/createFolder': Folder;
  'bookmarks/save': void;
  'bookmarks/list': readonly SavedItem[];
  'bookmarks/remove': void;
  /** Deletes the folder AND all items saved in it. */
  'bookmarks/removeFolder': void;
  'feedback/submit': void;
  'tabs/openSources': void;
  /** Current calendar month's AI spend (all generation paths). */
  'usage/get': MonthlyUsage;
  'sources/listCustom': readonly CustomFeed[];
  /** Validates the feed by fetching+parsing it once before saving. */
  'sources/addCustom': CustomFeed;
  'sources/removeCustom': void;
  /** Fetch-health ledger, most-broken sources first. */
  'sources/health': readonly SourceHealthEntry[];
  /** Readiness of Chrome's built-in on-device model. */
  'nano/status': NanoStatus;
}

// ───────────────────────── Chrome built-in AI (Gemini Nano) ─────────────────────────

/**
 * Readiness of the on-device model.
 * - `unavailable`  — this browser/device can't run it at all
 * - `downloadable` — supported, weights not fetched yet (user must opt in)
 * - `downloading`  — fetch in progress
 * - `available`    — ready to use
 */
export type NanoAvailability = 'unavailable' | 'downloadable' | 'downloading' | 'available';

export interface NanoStatus {
  readonly availability: NanoAvailability;
}

/** Streaming protocol on Port 'summary-stream'. */
export interface StreamStart {
  readonly type: 'stream/start';
  readonly clusterId: string;
  readonly summaryType: SummaryType;
  /**
   * The panel's currently-displayed cluster, sent so the background can resolve
   * it even after it has been evicted from the session index. clusterId stays
   * the source of truth; this payload is only a fallback (and must match it).
   */
  readonly cluster?: StoryCluster;
}
export type StreamEvent =
  | { readonly type: 'delta'; readonly section: keyof SummarySections; readonly text: string }
  | { readonly type: 'done'; readonly summary: Summary }
  | { readonly type: 'error'; readonly error: AppError };

export const STREAM_PORT = 'summary-stream' as const;

/**
 * Port for the on-device model download. Progress is streamed rather than
 * returned because the fetch is multi-gigabyte and can take minutes.
 */
export const NANO_PORT = 'nano-download' as const;

export type NanoDownloadEvent =
  | { readonly type: 'progress'; readonly fraction: number }
  | { readonly type: 'done'; readonly availability: NanoAvailability }
  | { readonly type: 'error'; readonly error: AppError };

export const DEFAULT_PREFS: Preferences = {
  country: 'IN',
  defaultSummaryType: 'short',
  theme: 'auto',
  monthlyBudgetUsd: 0,
  summaryLanguage: 'auto',
  followedTopics: [],
  digestEnabled: false,
  summaryProfile: 'auto',
};
