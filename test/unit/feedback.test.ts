import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { installChromeMock } from '../helpers/chromeMock';
import type { FakeChrome } from '../helpers/chromeMock';

const FEEDBACK_KEY = '__signalx_feedback_v1';

let fake: FakeChrome;

beforeEach(() => {
  vi.resetModules();
  fake = installChromeMock();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function load() {
  return import('../../src/background/storage/feedback');
}

function stored(): Array<Record<string, unknown>> {
  return (fake.storage.local.store.get(FEEDBACK_KEY) ?? []) as Array<Record<string, unknown>>;
}

describe('saveFeedback', () => {
  it('should record summaryType and reason for a summary', async () => {
    const { saveFeedback } = await load();
    await saveFeedback({ clusterId: 'c1', target: 'summary', verdict: 'down', summaryType: 'detailed', reason: 'too-long' });
    expect(stored()).toHaveLength(1);
    expect(stored()[0]).toMatchObject({ clusterId: 'c1', target: 'summary', verdict: 'down', summaryType: 'detailed', reason: 'too-long' });
    expect(typeof stored()[0]?.at).toBe('string');
  });

  it('should not record a summaryType for comparisons', async () => {
    const { saveFeedback } = await load();
    await saveFeedback({ clusterId: 'c3', target: 'comparison', verdict: 'up', summaryType: 'short' });
    expect(stored()[0]).not.toHaveProperty('summaryType');
  });

  it('should replace an earlier rating of the same result and keep the others', async () => {
    const { saveFeedback, feedbackStats } = await load();
    await saveFeedback({ clusterId: 'c1', target: 'summary', verdict: 'down', summaryType: 'short', reason: 'too-long' });
    await saveFeedback({ clusterId: 'c2', target: 'comparison', verdict: 'down' });
    await saveFeedback({ clusterId: 'c1', target: 'summary', verdict: 'up', summaryType: 'short' });
    expect(await feedbackStats()).toEqual({ up: 1, down: 1, adjustments: [] });
  });

  it('should adjust after the same complaint about two summaries, and stop once cleared', async () => {
    const { saveFeedback, feedbackStats, clearFeedback } = await load();
    const complain = (clusterId: string) =>
      saveFeedback({ clusterId, target: 'summary', verdict: 'down', summaryType: 'short', reason: 'too-long' });
    await complain('c1');
    await complain('c1'); // the same summary again is still one complaint
    expect((await feedbackStats()).adjustments).toEqual([]);
    await complain('c2');
    expect((await feedbackStats()).adjustments).toEqual(['too-long']);
    await clearFeedback();
    expect(await feedbackStats()).toEqual({ up: 0, down: 0, adjustments: [] });
  });
});

describe('adjustmentsFrom', () => {
  const said = (...reasons: ('too-long' | 'missing-detail' | 'inaccurate')[]) =>
    reasons.map((reason) => ({ target: 'summary' as const, reason }));

  it('should not ask for both shorter and longer summaries', async () => {
    const { adjustmentsFrom } = await load();
    expect(adjustmentsFrom(said('too-long', 'too-long', 'missing-detail', 'missing-detail'))).toEqual([]);
    expect(adjustmentsFrom(said('too-long', 'too-long', 'missing-detail', 'missing-detail', 'missing-detail'))).toEqual(['missing-detail']);
  });

  it('should forget complaints once 20 newer ratings exist', async () => {
    const { adjustmentsFrom } = await load();
    const later = Array.from({ length: 20 }, () => ({ target: 'summary' as const, reason: undefined }));
    expect(adjustmentsFrom([...said('inaccurate', 'inaccurate'), ...later])).toEqual([]);
  });
});
