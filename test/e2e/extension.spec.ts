import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test, type BrowserContext } from '@playwright/test';

/**
 * E2E smoke: the built extension actually loads — service worker registers,
 * the panel renders, the feed reaches a terminal state (stories, empty, or an
 * error card — never a stuck skeleton), and the settings screen shows every
 * section. Network is live; assertions accept offline outcomes so the suite
 * is hermetic to connectivity, not to extension breakage.
 */

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '../../dist');

let context: BrowserContext;
let extensionId: string;

test.beforeAll(async () => {
  if (!existsSync(resolve(DIST, 'manifest.json'))) {
    throw new Error('dist/manifest.json missing — run `npm run build` before the E2E suite.');
  }
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
  });
  let sw = context.serviceWorkers()[0];
  sw ??= await context.waitForEvent('serviceworker');
  extensionId = new URL(sw.url()).host;
});

test.afterAll(async () => {
  await context.close();
});

async function openPanel(): Promise<import('@playwright/test').Page> {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/src/panel/panel.html`);
  return page;
}

test('service worker registers and manifest identity is correct', async () => {
  expect(extensionId).toMatch(/^[a-p]{32}$/);
  const sw = context.serviceWorkers()[0];
  expect(sw?.url()).toContain('background.js');
});

test('first-run onboarding renders and skip leads to a terminal feed state', async () => {
  const page = await openPanel();
  await expect(page.locator('.brand, .title').first()).toContainText(/SignalX/i);

  // Fresh profile: the keyless first-run screen must offer a no-key path.
  const skip = page.getByRole('button', { name: /skip/i });
  await expect(skip).toBeVisible();
  await skip.click();

  // Feed shell after skipping.
  await expect(page.locator('.search-input').first()).toBeVisible();

  // Terminal state: story cards, an explicit empty state, or an error card —
  // anything but skeletons forever.
  await expect(page.locator('.card, .empty-state, .err-card').first()).toBeVisible({
    timeout: 30_000,
  });
  await page.close();
});

test('settings screen renders provider grid and every v1.3/v1.4 section', async () => {
  const page = await openPanel();
  await page.goto(`chrome-extension://${extensionId}/src/panel/panel.html#settings`);
  // Navigate via the rail (hash routing is not used) — click the settings icon.
  const settingsBtn = page.locator('[aria-label*="ettings"]').first();
  if (await settingsBtn.isVisible().catch(() => false)) {
    await settingsBtn.click();
  }
  const body = page.locator('body');
  await expect(body).toContainText('AI Provider', { timeout: 15_000 });
  await expect(body).toContainText('Ollama (local)');
  await expect(body).toContainText('Key storage');
  await expect(body).toContainText('AI spend & monthly budget');
  await expect(body).toContainText('Deep summaries');
  await expect(body).toContainText('Digest notifications');
  await expect(body).toContainText('Custom RSS feeds');
  await expect(body).toContainText('Source health');
  await page.close();
});

test('offscreen extraction document is packaged at the path the worker expects', async () => {
  const page = await context.newPage();
  const res = await page.goto(`chrome-extension://${extensionId}/src/offscreen/offscreen.html`);
  expect(res?.ok()).toBe(true);
  await page.close();
});
