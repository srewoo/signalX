import { describe, it, expect } from 'vitest';
import { coverageSpread, leanLabel, leanOf } from '../../src/shared/lean';

describe('leanOf', () => {
  it('should label known sources', () => {
    expect(leanOf('guardian')).toBe('left');
    expect(leanOf('wsj')).toBe('center-right');
    expect(leanOf('bbc')).toBe('state');
  });

  it('should return unrated for unknown and custom sources', () => {
    expect(leanOf('cf_abc123')).toBe('unrated');
    expect(leanOf('')).toBe('unrated');
  });

  it('should be case-insensitive', () => {
    expect(leanOf('BBC')).toBe('state');
  });
});

describe('coverageSpread', () => {
  it('should count sources per lean in a fixed order', () => {
    expect(coverageSpread(['nyt', 'ndtv', 'wsj', 'bbc'])).toBe(
      'Coverage spread: 2 center-left · 1 center-right · 1 public/state-funded',
    );
  });

  it('should return empty for no sources', () => {
    expect(coverageSpread([])).toBe('');
  });
});

describe('leanLabel', () => {
  it('should produce display labels', () => {
    expect(leanLabel('center-left')).toBe('Center-left');
    expect(leanLabel('state')).toBe('Public/state-funded');
  });
});

import { blindspot, outletId, ownershipOf } from '../../src/shared/lean';

describe('blindspot', () => {
  it('should flag a right-side gap when enough rated sources all lean left/center', () => {
    // guardian=left, nyt=center-left, reuters=center → no right side present
    expect(blindspot(['guardian', 'nyt', 'reuters'])).toMatch(/no center-right or right/i);
  });

  it('should flag a left-side gap when coverage is all center/right', () => {
    expect(blindspot(['wsj', 'reuters', 'politico'])).toMatch(/no left or center-left/i);
  });

  it('should stay silent when both sides are present', () => {
    expect(blindspot(['guardian', 'wsj', 'reuters'])).toBeNull();
  });

  it('should stay silent for small clusters (fewer than 3 rated sources)', () => {
    expect(blindspot(['guardian', 'bbc'])).toBeNull();
  });

  it('should not count state or unrated outlets toward either side', () => {
    // Only 2 rated (guardian, nyt) + state/unrated → below threshold
    expect(blindspot(['guardian', 'nyt', 'bbc', 'hackernews'])).toBeNull();
  });
});

describe('ownershipOf', () => {
  it('should classify known broadcasters and default the rest to private', () => {
    expect(ownershipOf('bbc')).toBe('public-broadcaster');
    expect(ownershipOf('npr')).toBe('nonprofit');
    expect(ownershipOf('aljazeera')).toBe('state-owned');
    expect(ownershipOf('wsj')).toBe('private');
  });
});

describe('blindspot with a roster', () => {
  const leftOnly = ['nyt', 'ndtv', 'guardian'];

  it('should stay quiet when the feed carries no outlet on the missing side', () => {
    expect(blindspot(leftOnly, leftOnly)).toBeNull();
  });

  it('should warn when the feed carries one that is not on the story', () => {
    expect(blindspot(leftOnly, [...leftOnly, 'wsj'])).toMatch(/right-leaning outlet was found/);
  });
});

describe('outletId', () => {
  it('should recognise publishers in search results, which all share one source id', () => {
    const lean = (sourceName: string) => leanOf(outletId({ sourceId: 'gnews', sourceName }));
    expect(lean('The Guardian')).toBe('left');
    expect(lean('The Wall Street Journal')).toBe('center-right');
    expect(lean('Some Village Gazette')).toBe('unrated');
  });
});
