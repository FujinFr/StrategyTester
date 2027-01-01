// Entity → response DTO. Dates leave as ISO strings; a field that is absent leaves as null.
import type { HypeDto } from '../dto/market-response.dto';
import type { MetasDto } from '../dto/metas.dto';
import type { IHypeRecord } from '../interfaces/market-records.interface';
import type { IMeta, MetaWindow } from '../interfaces/metas.interface';

export function toHypeDto(hype: IHypeRecord): HypeDto {
  return {
    computedAt: hype.computedAt.toISOString(),
    score: hype.score ?? null,
    parts: hype.parts.map((part) => ({
      measure: part.measure, points: part.points, max: part.max, ratioBps: part.ratioBps ?? null, text: part.text,
    })),
  };
}

export function toMetasDto(metas: IMeta[], tokens: number, hours: MetaWindow, computedAt: Date): MetasDto {
  return {
    computedAt: computedAt.toISOString(),
    hours,
    tokens,
    metas: metas.map((meta) => ({
      word: meta.word, tokens: meta.tokens, creators: meta.creators, judged: meta.judged, pumped: meta.pumped,
      examples: meta.examples.map(({ mint, name, symbol }) => ({ mint, name, symbol })),
    })),
  };
}
