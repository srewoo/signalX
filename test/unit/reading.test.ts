import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installChromeMock } from '../helpers/chromeMock';
import { readState } from '../../src/panel/lib/reading';
import type { StoryCluster } from '../../src/shared/contracts';

beforeEach(() => { vi.resetModules(); installChromeMock(); });
afterEach(() => vi.unstubAllGlobals());

const cluster = (...ids: string[]) => ({ articles: ids.map((id) => ({ id })) }) as unknown as StoryCluster;

describe('readState', () => {
  it('should tell unread, read and updated stories apart', () => {
    const read = new Set(['a', 'b']);
    expect(readState(cluster('x', 'y'), read)).toEqual({ kind: 'unread' });
    expect(readState(cluster('a', 'b'), read)).toEqual({ kind: 'read' });
    expect(readState(cluster('a', 'b', 'c'), read)).toEqual({ kind: 'updated', added: 1 });
  });
});

describe('markRead', () => {
  it('should bound the list and keep what was read last', async () => {
    const { listRead, markRead } = await import('../../src/background/storage/reading');
    await markRead(['first', 'second']);
    await markRead(['first', ...Array.from({ length: 2998 }, (_, i) => `n${i}`)]);
    const all = await listRead();
    expect(all).toHaveLength(3000);
    await markRead(['last']);
    expect(await listRead()).toContain('first');
    expect(await listRead()).not.toContain('second');
  });
});
