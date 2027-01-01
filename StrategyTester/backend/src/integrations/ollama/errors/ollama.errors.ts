import { IntegrationRequestError } from '../../common/errors/integration.errors';

/** Any failure talking to Ollama: network, timeout, non-2xx status, malformed body. */
export class OllamaRequestError extends IntegrationRequestError {
  constructor(message: string) {
    super(message);
    this.name = 'OllamaRequestError';
  }
}

/** Ollama answered, but the token limit stopped it before the end: what it wrote is not a whole document. */
export class OllamaAnswerCutError extends OllamaRequestError {
  constructor() {
    super('chat: answer cut short by the token limit');
    this.name = 'OllamaAnswerCutError';
  }
}
