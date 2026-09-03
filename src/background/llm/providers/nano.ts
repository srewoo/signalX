import type { AppError, Result } from '../../../shared/contracts';
import { appError } from '../../result';
import type { OnDelta, ProviderClient, StreamOptions, StreamSuccess } from '../provider';
import { nanoApi, type NanoAvailability, type NanoSession } from './nanoTypes';

/**
 * Chrome built-in AI (Gemini Nano) provider. Keyless, free, and fully
 * on-device — nothing leaves the machine. Unlike every other provider this is
 * not an HTTP API: it talks to the `LanguageModel` global (Prompt API), so it
 * satisfies ProviderClient directly instead of going through runStream/SSE.
 *
 * The model is small (a few thousand tokens of context) and lower quality than
 * the cloud models — callers shrink prompts for it via promptLimits(), and the
 * panel shows a standing quality banner while it is the active provider.
 */

export const NANO_MODEL_ID = 'gemini-nano';

const UNSUPPORTED_MSG =
  "Chrome's built-in AI isn't available in this browser. It needs Chrome 138+ on desktop " +
  'with enough free disk space. Switch to another provider in Settings.';
const NOT_READY_MSG =
  "Chrome's built-in AI model hasn't been downloaded yet. Open Settings and choose " +
  '"Download model" to set it up.';
const TOO_LONG_MSG =
  "This story is too long for Chrome's built-in AI. Try a Short summary, or switch to a " +
  'cloud provider for full-length output.';

const fail = (error: AppError): Result<StreamSuccess> => ({ ok: false, error });

/** Availability of the on-device model; 'unavailable' when the API is absent. */
export async function nanoAvailability(): Promise<NanoAvailability> {
  const api = nanoApi();
  if (!api) return 'unavailable';
  try {
    return await api.availability();
  } catch {
    return 'unavailable';
  }
}

/**
 * Ensure the on-device model is downloaded, reporting progress 0..1. Creating a
 * session is what triggers the download; the session is destroyed immediately
 * afterwards since we only wanted the weights on disk.
 */
export async function downloadNanoModel(
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Result<{ availability: NanoAvailability }>> {
  const api = nanoApi();
  if (!api) return { ok: false, error: appError('PROVIDER_ERROR', UNSUPPORTED_MSG) };
  try {
    const session = await api.create({
      ...(signal ? { signal } : {}),
      monitor: (m) => m.addEventListener('downloadprogress', (e) => onProgress(e.loaded)),
    });
    session.destroy();
    return { ok: true, value: { availability: await nanoAvailability() } };
  } catch (e) {
    return { ok: false, error: mapNanoError(e) };
  }
}

/** Map a Prompt API exception to a safe AppError. Never leaks raw payloads. */
export function mapNanoError(e: unknown): AppError {
  const name = e instanceof Error ? e.name : '';
  switch (name) {
    case 'AbortError':
      return appError('TIMEOUT', "Chrome's built-in AI took too long. Please retry.");
    case 'NotSupportedError':
      return appError('PROVIDER_ERROR', UNSUPPORTED_MSG);
    case 'QuotaExceededError':
      return appError('PROVIDER_ERROR', TOO_LONG_MSG);
    case 'InvalidStateError':
    case 'NotReadableError':
      return appError('PROVIDER_ERROR', NOT_READY_MSG);
    default:
      return appError('PROVIDER_ERROR', "Chrome's built-in AI failed to respond. Please retry.");
  }
}

/**
 * Chrome has shipped promptStreaming() yielding both cumulative text and plain
 * deltas across versions. Normalize: if a chunk continues the text we already
 * have, it is cumulative and only the tail is new.
 */
export function nanoDelta(accumulated: string, chunk: string): string {
  if (chunk.length > accumulated.length && chunk.startsWith(accumulated)) {
    return chunk.slice(accumulated.length);
  }
  return chunk;
}

/** Reject a prompt that cannot fit the session's context before streaming it. */
async function fitsContext(session: NanoSession, text: string): Promise<boolean> {
  try {
    const used = await session.measureInputUsage(text);
    return used <= session.inputQuota;
  } catch {
    return true; // measurement unsupported — let the prompt through and map any throw
  }
}

export const nanoClient: ProviderClient = {
  async streamCompletion(opts: StreamOptions, onDelta: OnDelta): Promise<Result<StreamSuccess>> {
    const api = nanoApi();
    if (!api) return fail(appError('PROVIDER_ERROR', UNSUPPORTED_MSG));

    const availability = await nanoAvailability();
    if (availability === 'unavailable') return fail(appError('PROVIDER_ERROR', UNSUPPORTED_MSG));
    if (availability !== 'available') return fail(appError('PROVIDER_ERROR', NOT_READY_MSG));

    let session: NanoSession | null = null;
    try {
      session = await api.create({
        initialPrompts: [{ role: 'system', content: opts.system }],
        signal: opts.signal,
      });
      if (!(await fitsContext(session, opts.user))) {
        return fail(appError('PROVIDER_ERROR', TOO_LONG_MSG));
      }
      let text = '';
      for await (const chunk of session.promptStreaming(opts.user, { signal: opts.signal })) {
        const piece = nanoDelta(text, chunk);
        if (!piece) continue;
        text += piece;
        onDelta(piece);
      }
      // On-device inference reports no token usage and costs nothing; the
      // caller's chars/4 estimate against a $0 price table yields $0 either way.
      return { ok: true, value: { text } };
    } catch (e) {
      return fail(mapNanoError(e));
    } finally {
      session?.destroy();
    }
  },
};
