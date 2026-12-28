import type { Preferences, ProviderPublic, ProviderSettings } from '../../shared/contracts';
import { DEFAULT_PREFS, isKeylessProvider } from '../../shared/contracts';
import { log } from '../logger';
import { local, readRaw, removeKey, session, withSerializedWrite, writeRaw } from './area';
import { decryptString, encryptString } from './crypto';
import { preferencesSchema, storedProviderSchema } from './schemas';

const PROVIDER_KEY = '__signalx_provider_v1';
const PREFS_KEY = '__signalx_prefs_v1';

/**
 * Read the stored provider record from whichever area holds it. Persistent
 * (storage.local) wins; session-mode records live in storage.session and
 * vanish when the browser exits — that absence reads as "no provider", which
 * is exactly the promised behaviour of session-only keys.
 */
async function readStoredProvider(): Promise<{
  area: ReturnType<typeof local>;
  raw: unknown;
} | null> {
  const fromLocal = await readRaw(local(), PROVIDER_KEY);
  if (fromLocal !== undefined) return { area: local(), raw: fromLocal };
  const fromSession = await readRaw(session(), PROVIDER_KEY);
  if (fromSession !== undefined) return { area: session(), raw: fromSession };
  return null;
}

/** Read decrypted provider settings, or null if unset/corrupt. Never logs the key. */
export async function getProvider(): Promise<ProviderSettings | null> {
  const stored = await readStoredProvider();
  if (!stored) return null;
  const parsed = storedProviderSchema.safeParse(stored.raw);
  if (!parsed.success) {
    log.warn('provider settings corrupt; clearing');
    await removeKey(stored.area, PROVIDER_KEY);
    return null;
  }
  try {
    const apiKey = await decryptString(parsed.data.apiKey);
    return {
      provider: parsed.data.provider,
      apiKey,
      model: parsed.data.model,
      keyStorage: parsed.data.keyStorage ?? 'persistent',
    };
  } catch {
    log.warn('provider key decrypt failed; clearing');
    await removeKey(stored.area, PROVIDER_KEY);
    return null;
  }
}

/**
 * Provider config WITHOUT the key, for the UI. Presence is detected without
 * decrypting. Returns null if unset or corrupt.
 */
export async function getProviderPublic(): Promise<ProviderPublic | null> {
  const stored = await readStoredProvider();
  if (!stored) return null;
  const parsed = storedProviderSchema.safeParse(stored.raw);
  if (!parsed.success) return null;
  return {
    provider: parsed.data.provider,
    model: parsed.data.model,
    hasKey: true,
    keyStorage: parsed.data.keyStorage ?? 'persistent',
  };
}

/**
 * Encrypt and persist provider settings. An empty `apiKey` means "keep the
 * existing stored key" (model/provider-only update from the masked UI) — only
 * valid when a key is already stored for the SAME provider; otherwise the write
 * is a no-op (you can't configure a provider with no key). Serialized so a
 * model-change write can't race a key-change write and lose one.
 */
export async function setProvider(settings: ProviderSettings): Promise<void> {
  await withSerializedWrite(PROVIDER_KEY, async () => {
    let plain = settings.apiKey;
    // Local providers (Ollama, Chrome Nano) are keyless: an empty key is their
    // normal state, not a "keep existing" sentinel.
    if (!plain && !isKeylessProvider(settings.provider)) {
      const existing = await getProvider();
      if (!existing || existing.provider !== settings.provider) return; // nothing to preserve
      plain = existing.apiKey;
    }
    const keyStorage = settings.keyStorage ?? 'persistent';
    const apiKey = await encryptString(plain);
    const record = { provider: settings.provider, apiKey, model: settings.model, keyStorage };
    // Write to the chosen area and clear the other so a stale persistent copy
    // can't outlive a switch to session-only mode (and vice versa).
    if (keyStorage === 'session') {
      await writeRaw(session(), PROVIDER_KEY, record);
      await removeKey(local(), PROVIDER_KEY);
    } else {
      await writeRaw(local(), PROVIDER_KEY, record);
      await removeKey(session(), PROVIDER_KEY);
    }
  });
}

/** Forget the provider and its key, wherever it was kept. */
export async function removeProvider(): Promise<void> {
  await withSerializedWrite(PROVIDER_KEY, async () => {
    await removeKey(local(), PROVIDER_KEY);
    await removeKey(session(), PROVIDER_KEY);
  });
}

/** Read preferences, falling back to DEFAULT_PREFS on missing/corrupt data. */
export async function getPrefs(): Promise<Preferences> {
  const raw = await readRaw(local(), PREFS_KEY);
  if (raw === undefined) return DEFAULT_PREFS;
  const parsed = preferencesSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_PREFS;
}

export async function setPrefs(prefs: Preferences): Promise<void> {
  await withSerializedWrite(PREFS_KEY, async () => {
    await writeRaw(local(), PREFS_KEY, preferencesSchema.parse(prefs));
  });
}

/**
 * Merge a partial update into the stored prefs inside the serialized write, so
 * two fields changed back-to-back (or from two views) can't overwrite each
 * other with stale copies. Returns the merged prefs.
 */
export async function patchPrefs(patch: Partial<Preferences>): Promise<Preferences> {
  let next: Preferences = DEFAULT_PREFS;
  await withSerializedWrite(PREFS_KEY, async () => {
    next = preferencesSchema.parse({ ...(await getPrefs()), ...patch });
    await writeRaw(local(), PREFS_KEY, next);
  });
  return next;
}
