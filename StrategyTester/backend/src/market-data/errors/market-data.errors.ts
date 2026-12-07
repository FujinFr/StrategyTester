/** No source can serve candles (none configured yet, or the provider is down) → 503. */
export class MarketDataUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MarketDataUnavailableError';
  }
}

/** The caller asked for candles that do not exist (unknown coin, empty or truncated window) → 400. */
export class MarketDataRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MarketDataRequestError';
  }
}
