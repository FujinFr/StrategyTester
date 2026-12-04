import { IntegrationRequestError } from '../../common/errors/integration.errors';

/** Any failure talking to Ollama: network, timeout, non-2xx status, malformed body. */
export class OllamaRequestError extends IntegrationRequestError {
  constructor(message: string) {
    super(message);
    this.name = 'OllamaRequestError';
  }
}
