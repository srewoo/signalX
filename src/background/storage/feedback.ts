import { z } from 'zod';
import type { FeedbackReason, FeedbackStats, SummaryType } from '../../shared/contracts';
import { local, readRaw, removeKey, withSerializedWrite, writeRaw } from './area';
import { feedbackEntrySchema } from './schemas';

/**
 * Local ratings of AI output. Repeated complaints change how later summaries
 * are written (see llm/prompts.ts). Bounded to avoid unbounded growth.
 */

const FEEDBACK_KEY = '__signalx_feedback_v1';
const MAX_ENTRIES = 1000;
/** Only recent ratings count, so an adjustment fades once summaries improve. */
const RECENT = 20;
/** One complaint may be about one story; two is a preference. */
const MIN_REPEATS = 2;

const feedbackArr = z.array(feedbackEntrySchema);
type Entry = z.infer<typeof feedbackEntrySchema>;

export interface Rating {
  readonly clusterId: string;
  readonly target: 'summary' | 'comparison';
  readonly verdict: 'up' | 'down';
  readonly summaryType?: SummaryType | undefined;
  readonly reason?: FeedbackReason | undefined;
}

async function read(): Promise<readonly Entry[]> {
  const parsed = feedbackArr.safeParse(await readRaw(local(), FEEDBACK_KEY));
  return parsed.success ? parsed.data : [];
}

/** Record a rating. Rating the same result again replaces the earlier one. */
export async function saveFeedback(rating: Rating): Promise<void> {
  const { clusterId, target, verdict, reason } = rating;
  // Comparisons have no length.
  const summaryType = target === 'summary' ? rating.summaryType : undefined;
  await withSerializedWrite(FEEDBACK_KEY, async () => {
    const others = (await read()).filter(
      (e) => e.clusterId !== clusterId || e.target !== target || e.summaryType !== summaryType,
    );
    const entry: Entry = {
      clusterId,
      target,
      verdict,
      at: new Date().toISOString(),
      ...(summaryType ? { summaryType } : {}),
      ...(verdict === 'down' && reason ? { reason } : {}),
    };
    await writeRaw(local(), FEEDBACK_KEY, [...others, entry].slice(-MAX_ENTRIES));
  });
}

/** Repeated recent complaints. "Too long" and "missing detail" cancel out; the commoner one wins. */
export function adjustmentsFrom(entries: readonly Pick<Entry, 'target' | 'reason'>[]): readonly FeedbackReason[] {
  const recent = entries.filter((e) => e.target === 'summary').slice(-RECENT);
  const count = (r: FeedbackReason): number => recent.filter((e) => e.reason === r).length;
  const long = count('too-long');
  const thin = count('missing-detail');
  const out: FeedbackReason[] = [];
  if (long >= MIN_REPEATS && long > thin) out.push('too-long');
  if (thin >= MIN_REPEATS && thin > long) out.push('missing-detail');
  if (count('inaccurate') >= MIN_REPEATS) out.push('inaccurate');
  return out;
}

export async function feedbackStats(): Promise<FeedbackStats> {
  const entries = await read();
  const up = entries.filter((e) => e.verdict === 'up').length;
  return { up, down: entries.length - up, adjustments: adjustmentsFrom(entries) };
}

export async function clearFeedback(): Promise<void> {
  await withSerializedWrite(FEEDBACK_KEY, () => removeKey(local(), FEEDBACK_KEY));
}
