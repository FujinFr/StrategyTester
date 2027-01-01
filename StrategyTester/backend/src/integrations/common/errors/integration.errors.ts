/** Any failure talking to an external API (network, timeout, non-2xx, unreadable body). */
export class IntegrationRequestError extends Error {
  /** No answer within the time the caller gave: the service may be up, only slow. */
  timedOut = false;

  constructor(message: string) {
    super(message);
    this.name = 'IntegrationRequestError';
  }
}
