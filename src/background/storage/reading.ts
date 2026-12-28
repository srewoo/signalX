import { z } from 'zod';
import { local, readRaw, withSerializedWrite, writeRaw } from './area';

/**
 * Which articles the reader has opened, on this device only. Stored per article
 * rather than per story, because a story's id changes whenever an outlet joins it.
 */

const READ_KEY = '__signalx_read_v1';
const MAX_ENTRIES = 3000;
const schema = z.array(z.string());

export async function listRead(): Promise<readonly string[]> {
  const parsed = schema.safeParse(await readRaw(local(), READ_KEY));
  return parsed.success ? parsed.data : [];
}

export async function markRead(articleIds: readonly string[]): Promise<void> {
  await withSerializedWrite(READ_KEY, async () => {
    const all = new Set(await listRead());
    for (const id of articleIds) {
      all.delete(id); // re-adding moves it to the end, away from eviction
      all.add(id);
    }
    await writeRaw(local(), READ_KEY, [...all].slice(-MAX_ENTRIES));
  });
}
