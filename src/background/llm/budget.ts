import type { Result } from '../../shared/contracts';
import { appError, err, ok } from '../result';
import { getPrefs } from '../storage/settings';
import { getMonthlyUsage } from '../storage/usage';

/**
 * Monthly budget gate. Checked before every PAID LLM call (cache hits are
 * free and bypass it). 0 = unlimited. The cap is a hard stop, not advisory.
 *
 * Concurrent generations each run on their own stream port, so a plain
 * read-usage-then-generate-then-record gate has a TOCTOU hole: N in-flight
 * calls all read spend < cap and all proceed, overshooting the cap by up to N.
 * We close it with an in-memory reservation: reserveBudget adds the call's
 * estimated cost to `reservedUsd` under a serialization gate, so a sibling call
 * sees committed spend + outstanding reservations and is blocked once the cap
 * is reached. recordUsage commits the real cost; release() then drops the
 * reservation. This bounds concurrent overshoot to the same single crossing a
 * sequential caller would incur. (Scope: one SW lifetime — reservations live in
 * memory, matching the guarantee documented for the serialized storage writes.)
 */

let reservedUsd = 0;
let gate: Promise<unknown> = Promise.resolve();

/** Run fn serialized against other reservations so read+reserve is atomic. */
function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const run = gate.then(fn, fn);
  gate = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export interface BudgetHandle {
  /** Drop this reservation. Idempotent; call once generation settles. */
  readonly release: () => void;
}

const NOOP_HANDLE: BudgetHandle = { release: () => undefined };

function exceeded(cap: number, spent: number): Result<never> {
  return err(
    appError(
      'BUDGET_EXCEEDED',
      `Monthly AI budget of $${cap.toFixed(2)} reached ` +
        `($${spent.toFixed(2)} spent). Raise or remove the cap in Settings.`,
    ),
  );
}

/**
 * Reserve budget for a paid call. `estUsd` is a pre-call cost estimate. Returns
 * a handle whose release() frees the reservation (after recordUsage commits the
 * real cost). 0 = unlimited → a no-op handle.
 */
/**
 * Read-only headroom check for best-effort paid work (e.g. title embeddings)
 * that must never surface an error or reserve — a capped user still gets their
 * feed, just lexically clustered. Accounts for outstanding reservations.
 */
export async function hasBudgetHeadroom(): Promise<boolean> {
  const prefs = await getPrefs();
  if (prefs.monthlyBudgetUsd <= 0) return true;
  const usage = await getMonthlyUsage();
  return usage.totalUsd + reservedUsd < prefs.monthlyBudgetUsd;
}

export async function reserveBudget(estUsd: number): Promise<Result<BudgetHandle>> {
  return serialize(async () => {
    const prefs = await getPrefs();
    if (prefs.monthlyBudgetUsd <= 0) return ok(NOOP_HANDLE);
    const usage = await getMonthlyUsage();
    const committed = usage.totalUsd + reservedUsd;
    if (committed >= prefs.monthlyBudgetUsd) return exceeded(prefs.monthlyBudgetUsd, usage.totalUsd);
    const amount = Math.max(0, estUsd);
    reservedUsd += amount;
    let released = false;
    return ok({
      release: () => {
        if (released) return;
        released = true;
        reservedUsd = Math.max(0, reservedUsd - amount);
      },
    });
  });
}
