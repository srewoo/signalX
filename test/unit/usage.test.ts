import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { installChromeMock } from '../helpers/chromeMock';

beforeEach(() => {
  vi.resetModules();
  installChromeMock();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function loadUsage() {
  return import('../../src/background/storage/usage');
}

async function loadBudget() {
  return import('../../src/background/llm/budget');
}

async function loadSettings() {
  return import('../../src/background/storage/settings');
}

const JUNE = new Date('2026-06-15T12:00:00Z');
const JULY = new Date('2026-07-01T00:00:00Z');

describe('usage ledger', () => {
  it('should read zero when nothing is recorded', async () => {
    const { getMonthlyUsage } = await loadUsage();
    expect(await getMonthlyUsage(JUNE)).toEqual({ month: '2026-06', totalUsd: 0, requests: 0 });
  });

  it('should accumulate cost and request count within a month', async () => {
    const { getMonthlyUsage, recordUsage } = await loadUsage();
    await recordUsage(0.01, JUNE);
    await recordUsage(0.0205, JUNE);
    expect(await getMonthlyUsage(JUNE)).toEqual({
      month: '2026-06',
      totalUsd: 0.0305,
      requests: 2,
    });
  });

  it('should reset implicitly when the month rolls over', async () => {
    const { getMonthlyUsage, recordUsage } = await loadUsage();
    await recordUsage(5, JUNE);
    expect(await getMonthlyUsage(JULY)).toEqual({ month: '2026-07', totalUsd: 0, requests: 0 });
  });

  it('should ignore negative costs rather than reducing the total', async () => {
    const { getMonthlyUsage, recordUsage } = await loadUsage();
    await recordUsage(1, JUNE);
    await recordUsage(-99, JUNE);
    expect((await getMonthlyUsage(JUNE)).totalUsd).toBe(1);
  });
});

describe('budget gate', () => {
  it('should allow when no budget is configured (0 = unlimited)', async () => {
    const { checkBudget } = await loadBudget();
    const res = await checkBudget();
    expect(res.ok).toBe(true);
  });

  it('should block with BUDGET_EXCEEDED when spend reaches the cap', async () => {
    const { setPrefs, getPrefs } = await loadSettings();
    await setPrefs({ ...(await getPrefs()), monthlyBudgetUsd: 1 });
    const { recordUsage } = await loadUsage();
    await recordUsage(1.2);
    const { checkBudget } = await loadBudget();
    const res = await checkBudget();
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('BUDGET_EXCEEDED');
  });

  it('should allow while spend is under the cap', async () => {
    const { setPrefs, getPrefs } = await loadSettings();
    await setPrefs({ ...(await getPrefs()), monthlyBudgetUsd: 10 });
    const { recordUsage } = await loadUsage();
    await recordUsage(0.5);
    const { checkBudget } = await loadBudget();
    expect((await checkBudget()).ok).toBe(true);
  });
});
