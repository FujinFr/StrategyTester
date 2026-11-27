import { IntegrationRequestError } from '../../common/errors/integration.errors';

/** Any failure talking to Hyperliquid: network, timeout, non-2xx status, malformed body. */
export class HyperliquidRequestError extends IntegrationRequestError {
  constructor(message: string) {
    super(message);
    this.name = 'HyperliquidRequestError';
  }
}
