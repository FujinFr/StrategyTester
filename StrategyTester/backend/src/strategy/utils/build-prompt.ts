// The prompts sent to the local AI. Pure text builders, no I/O.
import type { IOllamaMessage } from '../../integrations/ollama/interfaces/ollama.interface';

const EXAMPLE_TEXT = 'Go long when the 10-period SMA is above the 30-period SMA, short when it is below.';
const EXAMPLE_RULE = {
  version: 1,
  long: { type: 'gt', left: { type: 'sma', period: 10 }, right: { type: 'sma', period: 30 } },
  short: { type: 'lt', left: { type: 'sma', period: 10 }, right: { type: 'sma', period: 30 } },
};

export function buildSystemPrompt(schema: object): string {
  return [
    'You translate a trading strategy described in natural language into ONE JSON document.',
    'Answer with the JSON only: no prose, no markdown fence.',
    'It MUST validate against this JSON Schema (draft 2020-12):',
    JSON.stringify(schema),
    'Every node has the form {"type": "<name>", ...params}; a constant is {"type":"const","value":30}.',
    'Omit "short" if the user never wants to sell short.',
    `Example — text: "${EXAMPLE_TEXT}"`,
    `JSON: ${JSON.stringify(EXAMPLE_RULE)}`,
  ].join('\n');
}

/** Sent after an invalid answer: the precise error, so the AI can fix only that. */
export function buildRepairMessage(error: string): IOllamaMessage {
  return {
    role: 'user',
    content: `Your JSON is invalid:\n${error}\nAnswer again with the corrected JSON only.`,
  };
}
