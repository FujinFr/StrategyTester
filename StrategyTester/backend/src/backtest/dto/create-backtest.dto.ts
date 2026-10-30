// ≈ BacktestRequest.java — mirror of frontend/src/features/backtest/types.ts.
import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsInt, IsNumber, Min } from 'class-validator';

export class CreateBacktestDto {
  @ApiProperty({ description: 'Strategy selected in the engine switch (0 = SmaCrossover)' })
  @IsInt()
  strategyId: number;

  @ApiProperty({ type: [Number], description: 'Strategy settings, e.g. [fast, slow]' })
  @IsArray()
  @IsNumber({}, { each: true })
  params: number[];

  @ApiProperty()
  @IsNumber()
  initialCapital: number;

  @ApiProperty({ description: 'Fees in basis points, applied on entry AND exit' })
  @IsNumber()
  @Min(0)
  feeBps: number;

  @ApiProperty({ description: 'Unix seconds, UTC' })
  @IsInt()
  beginTime: number;

  @ApiProperty({ description: 'Unix seconds, UTC' })
  @IsInt()
  endTime: number;
}
