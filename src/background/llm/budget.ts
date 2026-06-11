import type { Result } from '../../shared/contracts';
import { appError, err, ok } from '../result';
import { getPrefs } from '../storage/settings';
import { getMonthlyUsage } from '../storage/usage';

/**
 * Monthly budget gate. Checked before every PAID LLM call (cache hits are
 * free and bypass it). 0 = unlimited. The cap is a hard stop, not advisory.
 */
export async function checkBudget(): Promise<Result<void>> {
  const prefs = await getPrefs();
  if (prefs.monthlyBudgetUsd <= 0) return ok(undefined);
  const usage = await getMonthlyUsage();
  if (usage.totalUsd >= prefs.monthlyBudgetUsd) {
    return err(
      appError(
        'BUDGET_EXCEEDED',
        `Monthly AI budget of $${prefs.monthlyBudgetUsd.toFixed(2)} reached ` +
          `($${usage.totalUsd.toFixed(2)} spent). Raise or remove the cap in Settings.`,
      ),
    );
  }
  return ok(undefined);
}
