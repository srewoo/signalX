import type { ProviderSettings, Request, ResponseMap, Result } from '../shared/contracts';
import { err, ok } from './result';
import { getFeed, getTrending, search } from './feeds/index';
import { readSummaryCache } from './llm/summaryCache';
import { generateResearch } from './llm/research';
import { recommendSetup } from './setup';
import { generateComparison, generateOverview } from './llm/generate';
import { testKey } from './llm/client';
import { listModels } from './llm/models';
import { nanoAvailability } from './llm/providers/nano';
import { getClusterById, resolveCluster } from './feeds/cache';
import type { StoryCluster } from '../shared/contracts';
import { getPrefs, getProvider, getProviderPublic, patchPrefs, removeProvider, setProvider } from './storage/settings';
import {
  createFolder,
  listFolders,
  listItems,
  removeItem,
  removeFolder,
  saveItem,
} from './storage/bookmarks';
import { clearFeedback, feedbackStats, saveFeedback } from './storage/feedback';
import { exportLibrary, importLibrary } from './storage/library';
import { listRead, markRead } from './storage/reading';
import { getMonthlyUsage } from './storage/usage';
import { addCustomFeed, listCustomFeeds, removeCustomFeed } from './feeds/custom';
import { getSourceHealth } from './feeds/health';
import { sourcesFor } from './feeds/sources';
import { getBriefing, syncBriefingAlarm, takeBriefingPending } from './briefing';
import { syncDigestAlarm } from './digest';
import { readPage } from './page';
import { openSources } from './tabs';
import { appError } from './result';

type Resp<K extends Request['type']> = Result<ResponseMap[K]>;

/** Resolve provider settings or a NO_KEY error for AI actions. */
async function requireProvider(): Promise<Result<ProviderSettings>> {
  const provider = await getProvider();
  if (!provider) return err(appError('NO_KEY', 'Add an API key to use AI features.'));
  return ok(provider);
}

async function handleCompare(
  clusterId: string,
  fallback?: StoryCluster,
): Promise<Resp<'compare/get'>> {
  const cluster = await resolveCluster(clusterId, fallback);
  if (!cluster) return err(appError('INTERNAL', 'That story is no longer available. Refresh the feed.'));
  const provider = await requireProvider();
  if (!provider.ok) return err(provider.error);
  return generateComparison(cluster, provider.value);
}

async function handleResearch(
  clusterId: string,
  fallback?: StoryCluster,
): Promise<Resp<'research/get'>> {
  const cluster = await resolveCluster(clusterId, fallback);
  if (!cluster) return err(appError('INTERNAL', 'That story is no longer available. Refresh the feed.'));
  const provider = await requireProvider();
  if (!provider.ok) return err(provider.error);
  return generateResearch(cluster, provider.value);
}

async function handleOverview(
  req: Extract<Request, { type: 'search/overview' }>,
): Promise<Resp<'search/overview'>> {
  const provider = await requireProvider();
  if (!provider.ok) return err(provider.error);
  // Resolve clusterIds via the session index; silently skip ids that no longer
  // resolve (feed may have rotated). If NONE resolve, there's nothing to
  // summarize — surface INTERNAL so the panel prompts a refresh.
  const resolved = await Promise.all(req.clusterIds.map((id) => getClusterById(id)));
  const clusters = resolved.filter((c): c is StoryCluster => c !== null);
  if (clusters.length === 0) {
    return err(appError('INTERNAL', 'Those stories are no longer available. Refresh and retry.'));
  }
  return generateOverview(req.query, clusters, provider.value, req.mode);
}

async function handleTestKey(req: Extract<Request, { type: 'settings/testKey' }>): Promise<Resp<'settings/testKey'>> {
  const res = await testKey(req.settings);
  if (!res.ok) return err(res.error);
  return ok(res.value);
}

/** Dispatch a validated Request to its handler. Exhaustive over Request['type']. */
export async function route(req: Request): Promise<Result<unknown>> {
  switch (req.type) {
    case 'feed/get':
      return getFeed(req.country, req.category);
    case 'feed/trending':
      return getTrending(req.country);
    case 'search/query':
      return search(req.query, req.country);
    case 'summary/get': {
      const [provider, prefs] = await Promise.all([getProvider(), getPrefs()]);
      const cached = provider
        ? await readSummaryCache(
            req.clusterId, req.summaryType, provider.provider, provider.model, prefs.summaryLanguage,
            prefs.summaryProfile,
          )
        : null;
      return ok(cached);
    }
    case 'compare/get':
      return handleCompare(req.clusterId, req.cluster);
    case 'research/get':
      return handleResearch(req.clusterId, req.cluster);
    case 'setup/recommend':
      return recommendSetup(req.interests, await getProvider());
    case 'settings/getProvider':
      // Public (keyless) shape only — the decrypted key never reaches the panel.
      return ok(await getProviderPublic());
    case 'settings/setProvider':
      await setProvider(req.settings);
      return ok(undefined);
    case 'settings/removeProvider':
      await removeProvider();
      return ok(undefined);
    case 'settings/testKey':
      return handleTestKey(req);
    case 'settings/listModels': {
      // The masked UI sends no key; fall back to the stored key for the same
      // provider so model listing works without exposing the key to the panel.
      let settings = req.settings;
      if (!settings.apiKey) {
        const stored = await getProvider();
        if (stored && stored.provider === settings.provider) {
          settings = { ...settings, apiKey: stored.apiKey };
        }
      }
      return listModels(settings);
    }
    case 'settings/getPrefs':
      return ok(await getPrefs());
    case 'settings/patchPrefs': {
      const next = await patchPrefs(req.patch);
      // Re-arming restarts the countdown, so only do it for prefs the alarms use.
      if ('digestEnabled' in req.patch || 'followedTopics' in req.patch) void syncDigestAlarm();
      if ('briefingEnabled' in req.patch || 'briefingHour' in req.patch) void syncBriefingAlarm();
      return ok(next);
    }
    case 'bookmarks/listFolders':
      return ok(await listFolders());
    case 'bookmarks/createFolder':
      return ok(await createFolder(req.name));
    case 'bookmarks/save':
      await saveItem(req.item);
      return ok(undefined);
    case 'bookmarks/list':
      return ok(await listItems(req.folderId));
    case 'bookmarks/remove':
      await removeItem(req.id);
      return ok(undefined);
    case 'bookmarks/removeFolder':
      await removeFolder(req.folderId);
      return ok(undefined);
    case 'search/overview':
      return handleOverview(req);
    case 'feedback/submit':
      await saveFeedback(req);
      return ok(undefined);
    case 'feedback/stats':
      return ok(await feedbackStats());
    case 'feedback/clear':
      await clearFeedback();
      return ok(undefined);
    case 'bookmarks/export':
      return ok(await exportLibrary());
    case 'bookmarks/import':
      return ok(await importLibrary(req.library));
    case 'tabs/openSources':
      return openSources(req.urls);
    case 'usage/get':
      return ok(await getMonthlyUsage());
    case 'sources/listCustom':
      return ok(await listCustomFeeds());
    case 'sources/addCustom':
      return addCustomFeed(req.url, req.name);
    case 'sources/removeCustom':
      await removeCustomFeed(req.id);
      return ok(undefined);
    case 'sources/health':
      return ok(await getSourceHealth());
    case 'sources/roster':
      return ok(sourcesFor(req.country).map(({ sourceId, sourceName }) => ({ sourceId, sourceName })));
    case 'page/read':
      return readPage();
    case 'reading/list':
      return ok({ articleIds: await listRead() });
    case 'reading/mark':
      await markRead(req.articleIds);
      return ok(undefined);
    case 'briefing/get':
      return getBriefing(req.country);
    case 'briefing/takePending':
      return ok({ pending: await takeBriefingPending() });
    case 'nano/status':
      return ok({ availability: await nanoAvailability() });
    default:
      return assertNever(req);
  }
}

function assertNever(x: never): never {
  throw new Error(`Unhandled request: ${JSON.stringify(x)}`);
}
