// Fields shared by both backtest routes (Voie A and Voie B): capital, fees, candle window.
// Bounds = first line of defence; the C++ re-checks (it never trusts the caller).
import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNumber, IsPositive, Max, Min } from 'class-validator';
import { IsCoin } from '../../common/validators/is-coin.validator';
import { MAX_UNIX_SECONDS } from '../../market-data/interfaces/candle.interface';
import { IsGreaterThan } from '../../common/validators/is-greater-than.validator';
import { IsCandleInterval } from '../../common/validators/is-candle-interval.validator';
import { DEFAULT_CANDLE_INTERVAL, type TCandleInterval } from '../../market-data/interfaces/candle.interface';

export abstract class BacktestMarketDto {
  @IsCoin()
  coin: string;

  @IsCandleInterval()
  interval: TCandleInterval = DEFAULT_CANDLE_INTERVAL;

  @ApiProperty({ description: 'Starting capital, in quote currency; positive, at most 1e12' })
  @IsNumber()
  @IsPositive()
  @Max(1e12)
  initialCapital: number;

  @ApiProperty({ description: 'Fees in basis points (bps), applied on entry AND exit; in [0, 10000]' })
  @IsNumber()
  @Min(0)
  @Max(10000)
  feeBps: number;

  @ApiProperty({
    description: 'Slippage in basis points (bps): the price really paid is worse than the candle price by this much, on entry AND exit; in [0, 1000]',
    default: 0, required: false,
  })
  @IsNumber()
  @Min(0)
  @Max(1000)
  slippageBps: number = 0;

  @ApiProperty({ description: 'Window start, Unix seconds (UTC)' })
  @IsInt()
  @Min(0)
  @Max(MAX_UNIX_SECONDS)
  beginTime: number;

  @ApiProperty({ description: 'Window end, Unix seconds (UTC); strictly after beginTime' })
  @IsInt()
  @Min(0)
  @Max(MAX_UNIX_SECONDS)
  @IsGreaterThan('beginTime')
  endTime: number;
}
