// Text → rule (Voie B). The backend is customs + orchestrator, never builder: it asks the AI,
// checks the answer against the schema, and sends the precise error back until it is valid.
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV } from '../../config/config.constants';
import type { Env } from '../../config/env';
import { IntegrationRequestError } from '../../integrations/common/errors/integration.errors';
import { chat } from '../../integrations/ollama/POST/api/chat';
import { OllamaAnswerCutError } from '../../integrations/ollama/errors/ollama.errors';
import type { IOllamaMessage } from '../../integrations/ollama/interfaces/ollama.interface';
import { MAX_RULE_BYTES } from '../../engine/interfaces/engine.interface';
import { AiUnavailableError, RuleGenerationError } from '../errors/strategy.errors';
import type { IParsedRule, TRuleValidation } from '../interfaces/strategy.interface';
import { RuleSchemaProvider } from '../providers/rule-schema.provider';
import { MAX_PARSE_ATTEMPTS } from '../strategy.constants';
import { buildRepairMessage, buildSystemPrompt } from '../utils/build-prompt';

const TOO_SLOW = 'Local AI too slow: no valid rule within the time budget';

@Injectable()
export class StrategyParseService {
  private readonly logger = new Logger(StrategyParseService.name);
  /** One generation at a time: a local GPU serves one well, several badly. Single process → a flag is enough. */
  private busy = false;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly ruleSchema: RuleSchemaProvider,
  ) {}

  async parse(text: string): Promise<IParsedRule> {
    if (this.busy) throw new AiUnavailableError('Local AI busy, retry in a moment');
    this.busy = true;
    try {
      return await this.generate(text, Date.now() + this.env.STRATEGY_PARSE_TIMEOUT_SECONDS * 1000);
    } finally {
      this.busy = false;
    }
  }

  /** The repair loop, bounded by MAX_PARSE_ATTEMPTS and by the overall deadline. */
  private async generate(text: string, deadline: number): Promise<IParsedRule> {
    const messages: IOllamaMessage[] = [
      { role: 'system', content: buildSystemPrompt(this.ruleSchema.schema) },
      { role: 'user', content: text },
    ];
    let lastError = '';
    for (let attempt = 1; attempt <= MAX_PARSE_ATTEMPTS; attempt++) {
      const answer: string = await this.ask(messages, deadline);
      const checked = this.check(answer);
      if (checked.valid) return { rule: checked.rule, attempts: attempt };
      lastError = checked.errors;
      messages.push({ role: 'assistant', content: answer }, buildRepairMessage(lastError));
    }
    throw new RuleGenerationError(`No valid rule after ${MAX_PARSE_ATTEMPTS} attempts:\n${lastError}`);
  }

  /** One AI call within what is left of the budget; a transport failure is not retried → 503. */
  private async ask(messages: IOllamaMessage[], deadline: number): Promise<string> {
    const left: number = deadline - Date.now();
    if (left <= 0) throw new AiUnavailableError(TOO_SLOW);
    try {
      const req = { model: this.env.OLLAMA_MODEL, messages, format: this.ruleSchema.schema };
      return await chat(this.env.OLLAMA_URL, req, left);
    } catch (e) {
      if (e instanceof IntegrationRequestError) {
        // the cause names the internal host/port: logged, never sent to the client
        this.logger.warn(`Ollama call failed: ${e.message}`);
        throw new AiUnavailableError(describeFailure(e));
      }
      throw e;
    }
  }

  /** Size the engine accepts → JSON syntax → schema (size first: it also bounds the nesting depth). */
  private check(answer: string): { valid: true; rule: object } | { valid: false; errors: string } {
    if (Buffer.byteLength(answer, 'utf8') > MAX_RULE_BYTES) {
      return { valid: false, errors: `the rule exceeds ${MAX_RULE_BYTES} bytes` };
    }
    let rule: unknown;
    try {
      rule = JSON.parse(answer);
    } catch {
      return { valid: false, errors: 'the answer is not valid JSON' };
    }
    const validation: TRuleValidation = this.ruleSchema.validate(rule);
    if (!validation.valid) return validation;
    return { valid: true, rule: rule as object };
  }
}

/** What the user may know of a failed call: slow, cut or unreachable do not have the same remedy. */
function describeFailure(error: IntegrationRequestError): string {
  if (error.timedOut) return TOO_SLOW;
  if (error instanceof OllamaAnswerCutError) return 'Local AI answer cut short: try a shorter description';
  return 'Local AI unavailable';
}
