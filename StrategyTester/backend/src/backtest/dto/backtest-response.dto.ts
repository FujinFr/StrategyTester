// ≈ BacktestResponse / MetricsDto / TradeDto / EquityPoint (Java records).
import { ApiProperty } from '@nestjs/swagger';
import { ESide } from '../../engine/interfaces/engine.interface';

export class MetricsDto {
  @ApiProperty() totalReturnPct: number;
  @ApiProperty() cagrPct: number;
  @ApiProperty() sharpe: number;
  @ApiProperty() maxDDPct: number;
  @ApiProperty() winRatePct: number;
  @ApiProperty() profitFactor: number;
  @ApiProperty() numTrades: number;
}

export class EquityPointDto {
  @ApiProperty({ description: 'Unix seconds, UTC' }) time: number;
  @ApiProperty() equity: number;
}

export class TradeDto {
  @ApiProperty({ enum: ESide, enumName: 'ESide' }) side: ESide;
  @ApiProperty() entryTime: number;
  @ApiProperty() entryPrice: number;
  @ApiProperty() exitTime: number;
  @ApiProperty() exitPrice: number;
  @ApiProperty() returnPct: number;
}

export class BacktestResponseDto {
  @ApiProperty({ type: MetricsDto }) metrics: MetricsDto;
  @ApiProperty({ type: [EquityPointDto] }) equity: EquityPointDto[];
  @ApiProperty({ type: [TradeDto] }) trades: TradeDto[];
}
