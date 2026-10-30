/** No source can serve candles (none configured yet, or the provider is down) → 503. */
export class MarketDataUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MarketDataUnavailableError';
  }
}
