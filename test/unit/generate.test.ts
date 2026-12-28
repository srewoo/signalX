import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installChromeMock } from '../helpers/chromeMock';
import type { ProviderSettings, StoryCluster } from '../../src/shared/contracts';

const { streamWithRetry } = vi.hoisted(() => ({ streamWithRetry: vi.fn() }));
vi.mock('../../src/background/llm/client', () => ({ streamWithRetry }));
vi.mock('../../src/background/extract/index', () => ({ fetchClusterBodies: async () => new Map() }));

const settings: ProviderSettings = { provider: 'openai', apiKey: 'k', model: 'gpt-5-mini' };
const cluster: StoryCluster = {
  id: 'c1', headline: 'Rates', newestAt: '2026-12-28T10:00:00.000Z',
  articles: ['A', 'B'].map((n) => ({
    id: n, title: `${n} title`, url: `https://${n}.com`, sourceId: n, sourceName: n, publishedAt: '2026-12-28T10:00:00.000Z',
  })),
};
const replies = (json: object) =>
  streamWithRetry.mockResolvedValue({ ok: true, value: { text: JSON.stringify(json), inputTokens: 10, outputTokens: 10 } });
const SUMMARY = {
  whatHappened: 'Rates rose [1, 2].', keyEvents: ['Banks fell [7].'], importantQuotes: [], whatHappensNext: 'Unclear [2].',
  importance: 5, importanceReason: 'Affects loans [1].',
};

beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); installChromeMock(); });
afterEach(() => vi.unstubAllGlobals());

const load = () => import('../../src/background/llm/generate');
const lastUserPrompt = (): string => String(streamWithRetry.mock.lastCall?.[2]);

describe('generateSummary', () => {
  it('should store the numbered sources and drop citations that match none', async () => {
    replies(SUMMARY);
    const res = await (await load()).generateSummary(cluster, 'short', settings, () => undefined);
    if (!res.ok) throw new Error(res.error.message);
    expect(res.value.sections).toMatchObject({
      whatHappened: 'Rates rose [1][2].', keyEvents: ['Banks fell.'], whatHappensNext: 'Unclear [2].', importanceReason: 'Affects loans.',
    });
    expect(res.value.sources?.map((s) => s.url)).toEqual(['https://A.com', 'https://B.com']);
  });

  it('should reuse a saved summary, and write a new one for Redo', async () => {
    replies(SUMMARY);
    const { generateSummary } = await load();
    const run = (fresh?: boolean) => generateSummary(cluster, 'short', settings, () => undefined, undefined, fresh);
    await run();
    await run();
    expect(streamWithRetry).toHaveBeenCalledTimes(1);
    replies({ ...SUMMARY, whatHappened: 'Second version.' });
    const redone = await run(true);
    expect(streamWithRetry).toHaveBeenCalledTimes(2);
    expect(redone.ok && redone.value.sections.whatHappened).toBe('Second version.');
    // The new version replaces the saved one.
    const again = await run();
    expect(again.ok && again.value.sections.whatHappened).toBe('Second version.');
  });

  it('should ask for shorter summaries after two reports of "too long"', async () => {
    replies(SUMMARY);
    const { generateSummary } = await load();
    await generateSummary(cluster, 'short', settings, () => undefined);
    expect(lastUserPrompt()).not.toMatch(/too long/);
    const { saveFeedback } = await import('../../src/background/storage/feedback');
    for (const clusterId of ['x', 'y']) {
      await saveFeedback({ clusterId, target: 'summary', verdict: 'down', summaryType: 'short', reason: 'too-long' });
    }
    await generateSummary(cluster, 'short', settings, () => undefined, undefined, true);
    expect(lastUserPrompt()).toMatch(/too long/);
  });

  it('should not ask for or keep citations when there is one article', async () => {
    replies(SUMMARY);
    const res = await (await load()).generateSummary({ ...cluster, articles: cluster.articles.slice(0, 1) }, 'short', settings, () => undefined);
    expect(String(streamWithRetry.mock.lastCall?.[1])).not.toContain('square brackets');
    expect(res.ok && res.value.sections.whatHappened).toBe('Rates rose.');
  });
});

describe('generateComparison', () => {
  it('should pay once per story, even after the worker restarts', async () => {
    replies({ commonFacts: ['Both agree [1][2]'], perspectives: [{ sourceName: 'A', perspective: 'Up [1]' }], coverageDifferences: 'Tone [9]' });
    const first = await (await load()).generateComparison(cluster, settings);
    vi.resetModules(); // module variables are lost, storage.session is not
    const second = await (await load()).generateComparison(cluster, settings);
    expect(streamWithRetry).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
    expect(first.ok && first.value).toMatchObject({ commonFacts: ['Both agree [1][2]'], coverageDifferences: 'Tone', perspectives: [{ sourceName: 'A', perspective: 'Up' }] });
  });
});
