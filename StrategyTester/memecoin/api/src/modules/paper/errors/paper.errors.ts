/** No paper position has this id → 404. */
export class PositionNotFoundError extends Error {
  constructor() {
    super('Position not found');
    this.name = 'PositionNotFoundError';
  }
}

/** The worker has not written its report yet (paper trading never ran) → 404. */
export class PerformanceNotFoundError extends Error {
  constructor() {
    super('No paper results yet');
    this.name = 'PerformanceNotFoundError';
  }
}
