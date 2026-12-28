import { describe, expect, it } from 'vitest';
import { cleanCitations, splitCitations, stripCitations } from '../../src/shared/citations';

describe('cleanCitations', () => {
  it('should split lists, drop repeats and numbers that match no article', () => {
    expect(cleanCitations('Prices rose [1, 3, 3]. Banks fell[9].', 3)).toBe('Prices rose [1][3]. Banks fell.');
  });

  it('should leave bracketed years and words in quotes alone', () => {
    expect(cleanCitations('"Since [2019] [the bank] waited" [2]', 2)).toBe('"Since [2019] [the bank] waited" [2]');
  });
});

describe('splitCitations', () => {
  it('should return prose and numbers in order', () => {
    expect(splitCitations('A rose [1][2]. B fell.')).toEqual([{ text: 'A rose' }, { cite: 1 }, { cite: 2 }, { text: '. B fell.' }]);
  });

  it('should round-trip text without citations', () => {
    expect(splitCitations('Plain.')).toEqual([{ text: 'Plain.' }]);
    expect(stripCitations('Plain [1]. Text [2].')).toBe('Plain. Text.');
  });
});
