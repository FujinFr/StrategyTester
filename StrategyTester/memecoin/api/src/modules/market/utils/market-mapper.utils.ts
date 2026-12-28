// Entity → response DTO. Dates leave as ISO strings; a field that is absent leaves as null.
import type { HypeDto } from '../dto/market-response.dto';
import type { IHypeRecord } from '../interfaces/market-records.interface';

export function toHypeDto(hype: IHypeRecord): HypeDto {
  return {
    computedAt: hype.computedAt.toISOString(),
    score: hype.score ?? null,
    parts: hype.parts.map((part) => ({
      measure: part.measure, points: part.points, max: part.max, ratioBps: part.ratioBps ?? null, text: part.text,
    })),
  };
}
