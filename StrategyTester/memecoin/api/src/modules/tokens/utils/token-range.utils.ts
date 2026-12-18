// The [from, to] window of a history request: the DTO already refused any text that is not an ISO date-time.
import { parseIsoDateTime } from '../../../common/validators/is-iso-date-time.validator';
import type { HistoryQueryDto } from '../dto/tokens.dto';
import { InvalidInstantError, InvalidTimeRangeError } from '../errors/tokens.errors';
import type { ITimeRange } from '../interfaces/token-records.interface';

/** Both bounds are inclusive and optional; a reversed window is refused. */
export function toRange(query: HistoryQueryDto): ITimeRange {
  const range: ITimeRange = {};
  if (query.from !== undefined) range.from = toInstant('from', query.from);
  if (query.to !== undefined) range.to = toInstant('to', query.to);
  if (range.from && range.to && range.from > range.to) {
    throw new InvalidTimeRangeError();
  }
  return range;
}

/** Keeps an Invalid Date from ever reaching Mongo (CastError → 500). */
function toInstant(parameter: string, value: string): Date {
  const instant: Date | undefined = parseIsoDateTime(value);
  if (instant === undefined) {
    throw new InvalidInstantError(parameter);
  }
  return instant;
}
