// POST <OLLAMA_URL>/api/chat — ONE non-streaming completion; returns the assistant's text.
import { z } from 'zod';
import { postJson } from '../../../common/post-json';
import { readJson } from '../../../common/read-json';
import { OllamaRequestError } from '../../errors/ollama.errors';
import type { IOllamaChatRequest } from '../../interfaces/ollama.interface';
import { OLLAMA_CONTEXT_TOKENS, OLLAMA_MAX_TOKENS, OLLAMA_TIMEOUT_MS } from '../../ollama.constants';

const ChatResponseSchema = z.object({
  message: z.object({ role: z.string(), content: z.string() }),
});

/** `timeoutMs` lets the caller give less than the default when its own budget is shorter. */
export async function chat(baseUrl: string, req: IOllamaChatRequest, timeoutMs = OLLAMA_TIMEOUT_MS): Promise<string> {
  const response: Response = await postJson(
    new URL('/api/chat', baseUrl).toString(),
    {},
    { ...req, stream: false, options: { temperature: 0, num_predict: OLLAMA_MAX_TOKENS, num_ctx: OLLAMA_CONTEXT_TOKENS } },
    timeoutMs,
    (m) => new OllamaRequestError(m),
  );
  const parsed = ChatResponseSchema.safeParse(await readJson(response));
  if (!parsed.success) {
    throw new OllamaRequestError(`chat: unexpected response shape (${parsed.error.issues[0]?.message})`);
  }
  return parsed.data.message.content;
}
