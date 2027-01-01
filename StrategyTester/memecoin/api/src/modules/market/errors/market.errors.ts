/** The worker has not written what the verdicts were worth yet → 404. */
export class ReturnsNotFoundError extends Error {
  constructor() {
    super('No returns computed yet');
    this.name = 'ReturnsNotFoundError';
  }
}

/** The worker has not written the hype of the market yet → 404. */
export class HypeNotFoundError extends Error {
  constructor() {
    super('No market hype yet');
    this.name = 'HypeNotFoundError';
  }
}
