import type { Result } from '../../../shared/contracts';
import type { OnDelta, ProviderClient, StreamOptions, StreamSuccess } from '../provider';
import { runStream } from '../provider';

/**
 * Ollama local provider (http://localhost:11434). Keyless — runs entirely on
 * the user's machine, so AI features work with zero spend and zero key. The
 * chat endpoint streams NDJSON lines (one JSON object per line), not SSE.
 */

export const OLLAMA_BASE = 'http://localhost:11434';

interface OllamaChunk {
  readonly message?: { readonly content?: string };
  readonly done?: boolean;
  readonly prompt_eval_count?: number;
  readonly eval_count?: number;
}

/** Read an NDJSON stream, invoking onLine with each parsed object. */
async function readNdjson(
  res: Response,
  onLine: (chunk: OllamaChunk) => void,
  signal: AbortSignal,
): Promise<void> {
  const reader = res.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buffer = '';
  const dispatch = (line: string): void => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      onLine(JSON.parse(trimmed) as OllamaChunk);
    } catch {
      /* ignore malformed line */
    }
  };
  try {
    for (;;) {
      if (signal.aborted) throw new DOMException('aborted', 'AbortError');
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf('\n')) !== -1) {
        dispatch(buffer.slice(0, nl));
        buffer = buffer.slice(nl + 1);
      }
    }
    dispatch(buffer);
  } finally {
    if (signal.aborted) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export const ollamaClient: ProviderClient = {
  async streamCompletion(opts: StreamOptions, onDelta: OnDelta): Promise<Result<StreamSuccess>> {
    return runStream(
      () =>
        fetch(`${OLLAMA_BASE}/api/chat`, {
          method: 'POST',
          signal: opts.signal,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            model: opts.model,
            stream: true,
            options: { num_predict: opts.maxTokens },
            messages: [
              { role: 'system', content: opts.system },
              { role: 'user', content: opts.user },
            ],
          }),
        }),
      async (res) => {
        let text = '';
        let usage: { inputTokens: number; outputTokens: number } | undefined;
        await readNdjson(
          res,
          (chunk) => {
            const piece = chunk.message?.content;
            if (piece) {
              text += piece;
              onDelta(piece);
            }
            // The final (done) line carries real token counts.
            if (chunk.done && typeof chunk.prompt_eval_count === 'number') {
              usage = {
                inputTokens: chunk.prompt_eval_count,
                outputTokens: chunk.eval_count ?? 0,
              };
            }
          },
          opts.signal,
        );
        return { text, ...(usage ? { usage } : {}) };
      },
    );
  },
};
