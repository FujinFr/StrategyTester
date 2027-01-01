// POST <OLLAMA_URL>/api/chat — ONE non-streaming completion; returns the assistant's text.
import { z } from 'zod';
import { postJson } from '../../../common/post-json';
import { readJson } from '../../../common/read-json';
import { OllamaAnswerCutError, OllamaRequestError } from '../../errors/ollama.errors';
import type { IOllamaChatRequest } from '../../interfaces/ollama.interface';
import { OLLAMA_CONTEXT_TOKENS, OLLAMA_MAX_TOKENS } from '../../ollama.constants';

const ChatResponseSchema = z.object({
  message: z.object({ role: z.string(), content: z.string() }),
  done_reason: z.string().optional(),
});

/** Ollama's `done_reason` when the answer was cut by `num_predict` or by the context. */
const CUT_SHORT = 'length';

/**
 * `think: false`: a reasoning model (qwen3) would otherwise write its thoughts first, slow on a home machine and counted
 * in the same token limit as the rule. Top level on purpose: it is not one of the `options`.
 */
export async function chat(baseUrl: string, req: IOllamaChatRequest, timeoutMs: number): Promise<string> {
  const response: Response = await postJson(
    new URL('/api/chat', baseUrl).toString(),
    {},
    {
      ...req,
      stream: false,
      think: false,
      options: { temperature: 0, num_predict: OLLAMA_MAX_TOKENS, num_ctx: OLLAMA_CONTEXT_TOKENS },
    },
    timeoutMs,
    (m) => new OllamaRequestError(m),
  );
  const parsed = ChatResponseSchema.safeParse(await readJson(response));
  if (!parsed.success) {
    throw new OllamaRequestError(`chat: unexpected response shape (${parsed.error.issues[0]?.message})`);
  }
  // a cut answer is never a whole rule, and asking again would cost as long for the same end
  if (parsed.data.done_reason === CUT_SHORT) throw new OllamaAnswerCutError();
  return parsed.data.message.content;
}
