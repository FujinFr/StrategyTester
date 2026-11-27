// Fields shared by both backtest routes (Voie A and Voie B): capital, fees, candle window.
// Bounds = first line of defence; the C++ re-checks (it never trusts the caller).
import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNumber, IsPositive, Max, Min } from 'class-validator';
import { IsGreaterThan } from '../../common/validators/is-greater-than.validator';

export abstract class BacktestMarketDto {
  @ApiProperty()
  @IsNumber()
  @IsPositive()
  @Max(1e12)
  initialCapital: number;

  @ApiProperty({ description: 'Fees in basis points, applied on entry AND exit' })
  @IsNumber()
  @Min(0)
  @Max(10000)
  feeBps: number;

  @ApiProperty({ description: 'Unix seconds, UTC' })
  @IsInt()
  @Min(0)
  beginTime: number;

  @ApiProperty({ description: 'Unix seconds, UTC; strictly after beginTime' })
  @IsInt()
  @Min(0)
  @IsGreaterThan('beginTime')
  endTime: number;
}
