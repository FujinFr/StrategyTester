// An instant in ONE form only: YYYY-MM-DDTHH:mm:ss(.s{1,3})?(Z|±hh:mm), a real calendar date, an explicit offset.
// @IsISO8601 accepts week dates (2026-W48-1), ordinal dates (2026-335) and the basic form (20261201T000000Z):
// `new Date()` cannot read them (Invalid Date → a CastError → 500), and an offset-less time would be read in the
// server's time zone. `new Date()` alone is no better: it rolls 2026-02-30 over to March 2 and reads 24:00 as tomorrow.
import { buildMessage, ValidateBy } from 'class-validator';

const ISO_DATE_TIME = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

/** The instant, or undefined when `value` is not exactly the accepted form or names a day that does not exist. */
export function parseIsoDateTime(value: string): Date | undefined {
  const parts: RegExpExecArray | null = ISO_DATE_TIME.exec(value);
  if (parts === null) {
    return undefined;
  }
  const [year, month, day] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  if (new Date(Date.UTC(year, month - 1, day)).getUTCDate() !== day) { // 2026-02-30
    return undefined;
  }
  const instant: Date = new Date(value);
  return Number.isNaN(instant.getTime()) ? undefined : instant;
}

export function IsIsoDateTime(): PropertyDecorator {
  return ValidateBy({
    name: 'isIsoDateTime',
    validator: {
      validate: (value: unknown): boolean => typeof value === 'string' && parseIsoDateTime(value) !== undefined,
      defaultMessage: buildMessage((eachPrefix: string) => `${eachPrefix}$property must be a date-time like 2026-12-01T00:00:00Z or 2026-12-01T01:00:00+01:00`),
    },
  });
}
