// One validation + doc for the candle `interval` field, shared by every DTO that reads candles.
// Optional on the wire: the DTO property defaults to DEFAULT_CANDLE_INTERVAL.
import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { CANDLE_INTERVALS, DEFAULT_CANDLE_INTERVAL } from '../../market-data/interfaces/candle.interface';

export function IsCandleInterval(): PropertyDecorator {
  return applyDecorators(
    ApiPropertyOptional({ description: 'Candle interval', enum: CANDLE_INTERVALS, default: DEFAULT_CANDLE_INTERVAL }),
    IsOptional(),
    IsIn(CANDLE_INTERVALS),
  );
}
