import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';

/** Features driven end to end through the real service worker, nothing stubbed. */

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '../../dist');
const PARAGRAPH =
  'The harbour authority approved the new flood barrier on Tuesday after a two-year review of storm damage along the coast, officials said.';

let context: BrowserContext;
let panel: Page;
let server: Server;

const send = (message: object): Promise<{ ok: boolean; value?: unknown; error?: { message: string } }> =>
  panel.evaluate((m) => chrome.runtime.sendMessage(m), message);

test.beforeAll(async () => {
  server = createServer((_req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(`<title>Flood barrier approved</title><article><h1>Flood barrier approved</h1>${`<p>${PARAGRAPH}</p>`.repeat(6)}</article>`);
  });
  await new Promise<void>((done) => { server.listen(0, 'localhost', done); });
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
  });
  const sw = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  panel = await context.newPage();
  await panel.goto(`chrome-extension://${new URL(sw.url()).host}/src/panel/panel.html`);
});

test.afterAll(async () => {
  await context.close();
  server.close();
});

test('every country the panel offers is accepted', async () => {
  for (const country of ['IN', 'US', 'GB', 'AU', 'SG', 'AE', 'CA', 'IE', 'DE', 'FR', 'JP', 'BR', 'ZA', 'GLOBAL']) {
    expect(await send({ type: 'settings/patchPrefs', patch: { country } })).toMatchObject({ ok: true, value: { country } });
  }
  const feed = await send({ type: 'feed/get', country: 'JP', category: 'top' });
  expect(feed.error?.message ?? '').not.toContain('Malformed');
});

test('the open page is read and becomes a story', async () => {
  const article = await context.newPage();
  await article.goto(`http://localhost:${(server.address() as AddressInfo).port}/story`);
  await article.bringToFront();
  expect(await send({ type: 'page/read' })).toMatchObject({
    ok: true, value: { headline: 'Flood barrier approved', articles: [{ sourceId: 'page' }] },
  });
  await article.close();
});

test('a page without access explains what to do', async () => {
  const blocked = await context.newPage();
  await blocked.goto('chrome://version');
  await blocked.bringToFront();
  const res = await send({ type: 'page/read' });
  expect(res.error?.message).toContain('Click the SignalX icon');
  await blocked.close();
});

test('AI can be turned off from Settings', async () => {
  await send({ type: 'settings/setProvider', settings: { provider: 'ollama', apiKey: '', model: 'llama3.2' } });
  await panel.reload();
  await panel.getByRole('button', { name: 'Settings', exact: true }).click();
  await panel.getByRole('button', { name: 'Turn off AI' }).click();
  await panel.locator('.act-btn.danger').click();
  await expect(panel.getByRole('button', { name: 'Turn off AI' })).toHaveCount(0);
  expect(await send({ type: 'settings/getProvider' })).toEqual({ ok: true, value: null });
});

test('saved items survive export, delete and import', async () => {
  const folder = (await send({ type: 'bookmarks/createFolder', name: 'Work' })).value as { id: string };
  await send({ type: 'bookmarks/save', item: {
    kind: 'article', id: 'one', folderId: folder.id, savedAt: new Date().toISOString(),
    article: { id: 'one', title: 'Kept story', url: 'https://example.com/', sourceId: 's', sourceName: 'Example', publishedAt: new Date().toISOString() },
  } });
  await panel.getByRole('button', { name: 'Saved', exact: true }).click();
  const [download] = await Promise.all([panel.waitForEvent('download'), panel.getByRole('button', { name: 'Export' }).click()]);
  const file = await download.path();
  expect(readFileSync(file, 'utf8')).toContain('Kept story');

  await send({ type: 'bookmarks/removeFolder', folderId: folder.id });
  await panel.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: readFileSync(file) });
  await expect(panel.getByText('Added 1.')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Kept story', exact: true })).toBeVisible();
});

test('the briefing alarm follows its switch', async () => {
  const alarm = () => panel.evaluate(() => chrome.alarms.get('signalx-briefing'));
  await send({ type: 'settings/patchPrefs', patch: { briefingEnabled: true, briefingHour: 9 } });
  await expect.poll(async () => new Date((await alarm())?.scheduledTime ?? 0).getHours()).toBe(9);
  await send({ type: 'settings/patchPrefs', patch: { briefingEnabled: false } });
  await expect.poll(async () => await alarm() ?? null).toBeNull();
});

test('no page or worker breaks the content security policy', async () => {
  const problems: string[] = [];
  const sw = context.serviceWorkers()[0];
  sw?.on('console', (m) => { if (/Content Security Policy|unsafe-eval/i.test(m.text())) problems.push(m.text()); });
  panel.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  await panel.reload();
  await send({ type: 'settings/getPrefs' });
  await panel.getByRole('button', { name: 'Settings', exact: true }).click();
  expect(problems).toEqual([]);
});
