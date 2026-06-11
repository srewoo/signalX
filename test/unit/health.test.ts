import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { installChromeMock } from '../helpers/chromeMock';

beforeEach(() => {
  vi.resetModules();
  installChromeMock();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function load() {
  return import('../../src/background/feeds/health');
}

describe('source health ledger', () => {
  it('should count consecutive failures and reset on success', async () => {
    const { recordFetchOutcomes, getSourceHealth } = await load();
    await recordFetchOutcomes(new Map([['cnn', false]]));
    await recordFetchOutcomes(new Map([['cnn', false]]));
    let health = await getSourceHealth();
    expect(health.find((h) => h.sourceId === 'cnn')?.consecutiveFailures).toBe(2);

    await recordFetchOutcomes(new Map([['cnn', true]]));
    health = await getSourceHealth();
    expect(health.find((h) => h.sourceId === 'cnn')?.consecutiveFailures).toBe(0);
    expect(health.find((h) => h.sourceId === 'cnn')?.lastOkAt).not.toBeNull();
  });

  it('should keep lastOkAt null for a source that never succeeded', async () => {
    const { recordFetchOutcomes, getSourceHealth } = await load();
    await recordFetchOutcomes(new Map([['deadsource', false]]));
    const health = await getSourceHealth();
    expect(health.find((h) => h.sourceId === 'deadsource')?.lastOkAt).toBeNull();
  });

  it('should sort most-broken sources first', async () => {
    const { recordFetchOutcomes, getSourceHealth } = await load();
    await recordFetchOutcomes(new Map([['a', false], ['b', true]]));
    await recordFetchOutcomes(new Map([['a', false], ['b', true]]));
    const health = await getSourceHealth();
    expect(health[0]?.sourceId).toBe('a');
  });
});
