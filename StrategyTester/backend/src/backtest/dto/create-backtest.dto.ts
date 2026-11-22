// ≈ BacktestRequest.java — mirror of frontend/src/features/backtest/types.ts.
// Bounds = first line of defence; the C++ re-checks (it never trusts the caller).
import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsInt, IsNumber, IsPositive, Max, Min } from 'class-validator';
import { IsGreaterThan } from '../../common/validators/is-greater-than.validator';

export class CreateBacktestDto {
  @ApiProperty({ description: 'Strategy selected in the engine switch (0 = SmaCrossover)' })
  @IsInt()
  @Min(0)
  @Max(1000)
  strategyId: number;

  @ApiProperty({ type: [Number], description: 'Strategy settings, e.g. [fast, slow]: integers in [1, 5000]' })
  @IsArray()
  @ArrayMaxSize(16)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(5000, { each: true })
  params: number[];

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
