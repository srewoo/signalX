/** Panel/background message protocol. Re-exported by contracts.ts; import it from there. */

import type {
  AppError, Briefing, Category, CountryCode, CustomFeed, FeedbackReason, FeedbackStats, Folder, MonthlyUsage,
  OverviewMode, Preferences, ProviderPublic, ProviderSettings, Research, SavedItem, SavedLibrary,
  SetupPlan, SourceComparison, SourceHealthEntry, StoryCluster, Summary, SummarySections, SummaryType,
} from './contracts';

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
  /** Deletes the stored provider and key from both storage areas. */
  | { readonly type: 'settings/removeProvider' }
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
  | { readonly type: 'bookmarks/export' }
  | { readonly type: 'bookmarks/import'; readonly library: SavedLibrary }
  | { readonly type: 'search/overview'; readonly query: string; readonly clusterIds: readonly string[]; readonly mode?: OverviewMode }
  | { readonly type: 'feedback/submit'; readonly clusterId: string; readonly target: 'summary' | 'comparison'; readonly summaryType?: SummaryType; readonly verdict: 'up' | 'down'; readonly reason?: FeedbackReason }
  | { readonly type: 'feedback/stats' }
  | { readonly type: 'feedback/clear' }
  | { readonly type: 'tabs/openSources'; readonly urls: readonly string[] }
  | { readonly type: 'usage/get' }
  | { readonly type: 'sources/listCustom' }
  | { readonly type: 'sources/addCustom'; readonly url: string; readonly name: string }
  | { readonly type: 'sources/removeCustom'; readonly id: string }
  | { readonly type: 'sources/health' }
  /** Built-in outlets offered for a country. */
  | { readonly type: 'sources/roster'; readonly country: CountryCode }
  /** Turn the page in the active tab into a one-article story. */
  | { readonly type: 'page/read' }
  | { readonly type: 'reading/list' }
  | { readonly type: 'reading/mark'; readonly articleIds: readonly string[] }
  | { readonly type: 'briefing/get'; readonly country: CountryCode }
  /** True once after a briefing notification was clicked; reading it clears it. */
  | { readonly type: 'briefing/takePending' }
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
  'settings/removeProvider': void;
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
  'bookmarks/export': SavedLibrary;
  /** Merges by id; items already saved are left alone. */
  'bookmarks/import': { added: number; skipped: number };
  'feedback/submit': void;
  'feedback/stats': FeedbackStats;
  'feedback/clear': void;
  'tabs/openSources': void;
  /** Current calendar month's AI spend (all generation paths). */
  'usage/get': MonthlyUsage;
  'sources/listCustom': readonly CustomFeed[];
  /** Validates the feed by fetching+parsing it once before saving. */
  'sources/addCustom': CustomFeed;
  'sources/removeCustom': void;
  /** Fetch-health ledger, most-broken sources first. */
  'sources/health': readonly SourceHealthEntry[];
  'sources/roster': readonly { sourceId: string; sourceName: string }[];
  'page/read': StoryCluster;
  'reading/list': { articleIds: readonly string[] };
  'reading/mark': void;
  'briefing/get': Briefing;
  'briefing/takePending': { pending: boolean };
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
  /** Skip the cache and pay for a new summary (the Redo button). */
  readonly fresh?: boolean;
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

/** storage.session flag set when a briefing notification is clicked. */
export const BRIEFING_PENDING_KEY = '__signalx_briefing_pending' as const;
