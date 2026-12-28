import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installChromeMock } from '../helpers/chromeMock';
import { DEFAULT_PREFS, type StoryCluster } from '../../src/shared/contracts';

const feeds = vi.hoisted(() => ({ getFeed: vi.fn(), search: vi.fn() }));
vi.mock('../../src/background/feeds/index', () => feeds);

const story = (id: string, outlets: number, hoursAgo = 1): StoryCluster => {
  const at = new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
  return {
    id, headline: id, newestAt: at,
    articles: Array.from({ length: outlets }, (_, i) => ({ id: `${id}${i}`, title: `${id} ${i}`, url: `https://x.com/${id}/${i}`, sourceId: `s${i}`, sourceName: `S${i}`, publishedAt: at })),
  };
};
const found = (...clusters: StoryCluster[]) => ({ ok: true, value: { clusters, totalArticles: 1, fetchedAt: '', fromCache: false } });

beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); installChromeMock(); });
afterEach(() => vi.unstubAllGlobals());

async function briefing(followedTopics: readonly string[] = []) {
  await (await import('../../src/background/storage/settings')).setPrefs({ ...DEFAULT_PREFS, followedTopics });
  const res = await (await import('../../src/background/briefing')).getBriefing('GB');
  if (!res.ok) throw new Error('expected a briefing');
  return res.value;
}

describe('getBriefing', () => {
  it("should prefer the day's shared stories over single-outlet and older ones", async () => {
    feeds.getFeed.mockResolvedValue(found(story('solo', 1), story('big', 4), story('old', 9, 40), story('two', 2)));
    const ids = (await briefing()).stories.map((s) => s.id);
    expect(ids).not.toContain('old');
    expect(ids.at(-1)).toBe('solo');
  });

  it('should add one story per topic, without repeats or failed topics', async () => {
    feeds.getFeed.mockResolvedValue(found(story('big', 4)));
    feeds.search.mockImplementation(async (topic: string) => {
      if (topic === 'broken') return { ok: false, error: { code: 'OFFLINE', message: '' } };
      return topic === 'same' ? found(story('big', 4)) : found(story('big', 4), story(topic, 2));
    });
    const { topics } = await briefing(['broken', 'same', 'space']);
    expect(topics.map((t) => [t.topic, t.story.id])).toEqual([['space', 'space']]);
  });
});

describe('nextBriefingAt', () => {
  it('should pick today when the hour is ahead and tomorrow when it is not', async () => {
    const { nextBriefingAt } = await import('../../src/background/briefing');
    const now = new Date(2026, 11, 28, 8, 0, 0);
    expect(new Date(nextBriefingAt(9, now))).toEqual(new Date(2026, 11, 28, 9));
    expect(new Date(nextBriefingAt(8, now))).toEqual(new Date(2026, 11, 29, 8));
  });
});

describe('takeBriefingPending', () => {
  it('should be true once per notification click', async () => {
    const b = await import('../../src/background/briefing');
    await b.setBriefingPending();
    expect([await b.takeBriefingPending(), await b.takeBriefingPending()]).toEqual([true, false]);
  });
});
