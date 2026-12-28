/** The worker has not written the hype of the market yet → 404. */
export class HypeNotFoundError extends Error {
  constructor() {
    super('No market hype yet');
    this.name = 'HypeNotFoundError';
  }
}
