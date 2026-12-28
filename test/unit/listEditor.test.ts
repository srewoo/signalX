import { describe, expect, it } from 'vitest';
import { addProblem } from '../../src/panel/components/listEditor';

describe('addProblem', () => {
  it('should accept a new name while there is room', () => {
    expect(addProblem('Chess', ['Space'], 2)).toBeNull();
  });

  it('should refuse a name that differs only by case', () => {
    expect(addProblem('SPACE', ['Space'], 5)).toBe('"SPACE" is already in the list.');
  });

  it('should refuse when the list is full', () => {
    expect(addProblem('Chess', ['Space'], 1)).toBe('The list holds 1. Remove one first.');
  });
});
