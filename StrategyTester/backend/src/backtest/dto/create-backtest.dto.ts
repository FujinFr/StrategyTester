// ≈ BacktestRequest.java — mirror of frontend/src/features/backtest/types.ts.
// Bounds = first line of defence; the C++ re-checks (it never trusts the caller).
import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsInt, Max, Min } from 'class-validator';
import { BacktestMarketDto } from './backtest-market.dto';

export class CreateBacktestDto extends BacktestMarketDto {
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
}
