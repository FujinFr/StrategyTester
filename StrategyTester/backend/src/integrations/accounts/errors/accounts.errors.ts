import { IntegrationRequestError } from '../../common/errors/integration.errors';

/** The accounts service gave no usable answer (network, timeout, unexpected status or body): nobody can be let in. */
export class AccountsRequestError extends IntegrationRequestError {
  constructor(message: string) {
    super(message);
    this.name = 'AccountsRequestError';
  }
}
