import { describe, expect, it } from 'vitest';
import { requestSchema } from '../../src/background/requestSchema';
import { preferencesSchema } from '../../src/background/storage/schemas';
import { COUNTRY_CODES, DEFAULT_PREFS } from '../../src/shared/contracts';

const accepts = (req: unknown): boolean => requestSchema.safeParse(req).success;

const summary = {
  clusterId: 'c', type: 'detailed',
  sections: { whatHappened: 'x [1]', keyEvents: [], importantQuotes: [], whatHappensNext: '', importance: 7, importanceReason: 'why' },
  model: 'm', latencyMs: 1, estCostUsd: 0, cached: false, generatedAt: '2026-12-28T10:00:00.000Z', profile: 'finance-news',
  sources: [{ title: 'T', url: 'https://a.com', sourceName: 'A' }],
};
const item = { kind: 'summary', id: 'i', folderId: 'f', savedAt: '2026-12-28T10:00:00.000Z', headline: 'H', summary };

describe('every country the panel offers', () => {
  it.each(COUNTRY_CODES)('%s should pass the message check and the stored preferences check', (country) => {
    expect(accepts({ type: 'feed/get', country, category: 'top' })).toBe(true);
    expect(accepts({ type: 'settings/patchPrefs', patch: { country } })).toBe(true);
    expect(preferencesSchema.safeParse({ ...DEFAULT_PREFS, country }).success).toBe(true);
  });
});

describe('saving a summary', () => {
  it('should keep every field, including sources and importance', () => {
    const parsed = requestSchema.parse({ type: 'bookmarks/save', item });
    expect(parsed).toEqual({ type: 'bookmarks/save', item });
  });
});

describe('importing saved items', () => {
  const library = { app: 'signalx', version: 1, exportedAt: 'now', folders: [{ id: 'f', name: 'F' }], items: [item] };

  it('should accept an exported file', () => {
    expect(accepts({ type: 'bookmarks/import', library })).toBe(true);
  });

  it.each([
    ['another app', { ...library, app: 'other' }],
    ['a damaged item', { ...library, items: [{ kind: 'summary' }] }],
    ['too many items', { ...library, items: Array.from({ length: 5001 }, () => item) }],
  ])('should reject %s', (_name, bad) => {
    expect(accepts({ type: 'bookmarks/import', library: bad })).toBe(false);
  });
});
