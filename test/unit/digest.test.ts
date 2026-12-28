import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installChromeMock } from '../helpers/chromeMock';
import { DEFAULT_PREFS, type StoryCluster } from '../../src/shared/contracts';

const search = vi.hoisted(() => vi.fn());
vi.mock('../../src/background/feeds/index', () => ({ search }));

const create = vi.fn();
let prefs = { ...DEFAULT_PREFS, digestEnabled: true, followedTopics: ['rates'] as readonly string[] };

const story = (id: string, headline: string, ...articleIds: string[]): StoryCluster => ({
  id, headline, newestAt: '2026-12-28T10:00:00.000Z',
  articles: articleIds.map((a) => ({ id: a, title: `${headline} ${a}`, url: `https://${a}.com`, sourceId: a, sourceName: a, publishedAt: '2026-12-28T10:00:00.000Z' })),
});
const finds = (...clusters: StoryCluster[]) => search.mockResolvedValue({ ok: true, value: { clusters, totalArticles: 1 } });

async function run() {
  const { setPrefs } = await import('../../src/background/storage/settings');
  await setPrefs(prefs);
  await (await import('../../src/background/digest')).runDigest();
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  prefs = { ...DEFAULT_PREFS, digestEnabled: true, followedTopics: ['rates'] };
  Object.assign(installChromeMock(), { notifications: { create } });
});
afterEach(() => vi.unstubAllGlobals());

describe('runDigest', () => {
  it('should stay silent on the first pass, then name new stories', async () => {
    finds(story('1', 'Old', 'a', 'b'));
    await run();
    expect(create).not.toHaveBeenCalled();
    finds(story('1', 'Old', 'a', 'b'), story('2', 'Bank cuts rates', 'c', 'd', 'e'));
    await run();
    expect(create).toHaveBeenCalledOnce();
    expect(create.mock.calls[0]?.[1]).toMatchObject({ title: 'New story in a topic you follow', message: 'Bank cuts rates (3 outlets)' });
  });

  it('should not repeat a story when another outlet joins and its id changes', async () => {
    finds(story('1', 'Old', 'a', 'b'));
    await run();
    finds(story('1-changed', 'Old, reworded', 'c', 'a', 'b'));
    await run();
    expect(create).not.toHaveBeenCalled();
  });

  it('should announce a story once a second outlet confirms it', async () => {
    finds(story('1', 'Old', 'a', 'b'));
    await run();
    finds(story('2', 'Scoop', 'c'));
    await run();
    expect(create).not.toHaveBeenCalled();
    finds(story('3', 'Scoop', 'c', 'd'));
    await run();
    expect(create).toHaveBeenCalledOnce();
  });

  it('should treat a newly followed topic as a silent first pass', async () => {
    finds(story('1', 'Old', 'a', 'b'));
    await run();
    prefs = { ...prefs, followedTopics: ['rates', 'space'] };
    search.mockImplementation(async (topic: string) => ({
      ok: true, value: { clusters: [topic === 'space' ? story('9', 'Rocket', 'x', 'y') : story('1', 'Old', 'a', 'b')], totalArticles: 1 },
    }));
    await run();
    expect(create).not.toHaveBeenCalled();
  });

  it('should keep a topic known after one failed search', async () => {
    finds(story('1', 'Old', 'a', 'b'));
    await run();
    search.mockResolvedValue({ ok: false, error: { code: 'OFFLINE', message: '' } });
    await run();
    finds(story('2', 'New', 'c', 'd'));
    await run();
    expect(create).toHaveBeenCalledOnce();
  });
});

describe('digestText', () => {
  it('should lead with the most-covered and count the rest', async () => {
    const { digestText } = await import('../../src/background/digest');
    const { title, message } = digestText([
      story('1', 'Two', 'a', 'b'), story('2', 'Four', 'c', 'd', 'e', 'f'), story('3', 'Three', 'g', 'h', 'i'), story('4', 'Also two', 'j', 'k'),
    ]);
    expect(title).toBe('4 new stories in topics you follow');
    expect(message.split('\n')).toEqual(['Four (4 outlets)', 'Three (3 outlets)', 'Two (2 outlets)', 'and 1 more']);
  });
});
