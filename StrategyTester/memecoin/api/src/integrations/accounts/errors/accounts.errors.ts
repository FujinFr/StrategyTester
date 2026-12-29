/** The accounts service gave no usable answer (network, timeout, unexpected status or body): nobody can be let in. */
export class AccountsRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AccountsRequestError';
  }
}
