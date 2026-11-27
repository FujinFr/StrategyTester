/** Any failure talking to an external API (network, timeout, non-2xx, unreadable body). */
export class IntegrationRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IntegrationRequestError';
  }
}
