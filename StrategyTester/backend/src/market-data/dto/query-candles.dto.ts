import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { MAX_UNIX_SECONDS } from '../interfaces/candle.interface';
import { IsCoin } from '../../common/validators/is-coin.validator';
import { IsCandleInterval } from '../../common/validators/is-candle-interval.validator';
import { DEFAULT_CANDLE_INTERVAL, type TCandleInterval } from '../interfaces/candle.interface';

export class QueryCandlesDto {
  @IsCoin()
  coin: string;

  @IsCandleInterval()
  interval: TCandleInterval = DEFAULT_CANDLE_INTERVAL;

  @ApiProperty({ description: 'Window start, Unix seconds (UTC), included' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_UNIX_SECONDS)
  begin: number;

  @ApiProperty({ description: 'Window end, Unix seconds (UTC), included' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_UNIX_SECONDS)
  end: number;
}
