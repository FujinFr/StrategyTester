/** No paper position has this id → 404. */
export class PositionNotFoundError extends Error {
  constructor() {
    super('Position not found');
    this.name = 'PositionNotFoundError';
  }
}
