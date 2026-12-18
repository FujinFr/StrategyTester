/** No token has this mint → 404. */
export class TokenNotFoundError extends Error {
  constructor() {
    super('Token not found');
    this.name = 'TokenNotFoundError';
  }
}

/** The history window is reversed (`from` after `to`) → 400. */
export class InvalidTimeRangeError extends Error {
  constructor() {
    super('from must not be after to');
    this.name = 'InvalidTimeRangeError';
  }
}

/** A `from` / `to` value is not a valid date-time → 400. */
export class InvalidInstantError extends Error {
  constructor(parameter: string) {
    super(`${parameter} must be a valid date-time`);
    this.name = 'InvalidInstantError';
  }
}
