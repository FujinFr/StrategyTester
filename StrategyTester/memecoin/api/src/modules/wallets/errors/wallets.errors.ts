/** The address was never added to the watch list → 404. */
export class WalletNotFoundError extends Error {
  constructor() {
    super('Wallet not found');
    this.name = 'WalletNotFoundError';
  }
}

/** The address is already on the watch list and active → 409. */
export class WalletAlreadyWatchedError extends Error {
  constructor() {
    super('Wallet already watched');
    this.name = 'WalletAlreadyWatchedError';
  }
}
