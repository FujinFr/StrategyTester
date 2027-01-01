// ≈ BacktestResponse / MetricsDto / TradeDto / EquityPoint (Java records).
import { ApiProperty } from '@nestjs/swagger';
import { ESide } from '../../engine/interfaces/engine.interface';

export class MetricsDto {
  @ApiProperty({ description: 'Total return over the window, in %' }) totalReturnPct: number;
  @ApiProperty({ description: 'Compound annual growth rate, in % (365 periods per year)' }) cagrPct: number;
  @ApiProperty({ description: 'Annualised Sharpe ratio of the periodic returns (dimensionless)' }) sharpe: number;
  @ApiProperty({ description: 'Maximum drawdown: largest peak-to-trough equity drop, in %' }) maxDDPct: number;
  @ApiProperty({ description: 'Share of winning trades, in %' }) winRatePct: number;
  @ApiProperty({ description: 'Gross profit divided by gross loss (0 when there is no loss)' }) profitFactor: number;
  @ApiProperty({ description: 'Number of closed trades' }) numTrades: number;
}

export class EquityPointDto {
  @ApiProperty({ description: 'Candle time, Unix seconds (UTC)' }) time: number;
  @ApiProperty({ description: 'Account equity at that candle, in quote currency' }) equity: number;
}

export class TradeDto {
  @ApiProperty({ enum: ESide, enumName: 'ESide', description: 'Position direction' }) side: ESide;
  @ApiProperty({ description: 'Entry time, Unix seconds (UTC)' }) entryTime: number;
  @ApiProperty({ description: 'Entry price, in quote currency, before slippage' }) entryPrice: number;
  @ApiProperty({ description: 'Exit time, Unix seconds (UTC)' }) exitTime: number;
  @ApiProperty({ description: 'Exit price, in quote currency, before slippage' }) exitPrice: number;
  @ApiProperty({ description: 'Trade return, in %, net of fees and slippage' }) returnPct: number;
}

export class BuyAndHoldDto {
  @ApiProperty({ type: MetricsDto, description: 'Performance figures of buying at the start and holding, fees included' }) metrics: MetricsDto;
  @ApiProperty({ type: [EquityPointDto], description: 'Its equity curve, one point per candle' }) equity: EquityPointDto[];
}

export class BacktestResponseDto {
  @ApiProperty({ type: MetricsDto, description: 'Performance figures of the whole run' }) metrics: MetricsDto;
  @ApiProperty({ type: [EquityPointDto], description: 'Equity curve, one point per candle' }) equity: EquityPointDto[];
  @ApiProperty({ type: [TradeDto], description: 'Closed trades, in chronological order' }) trades: TradeDto[];
  @ApiProperty({ type: BuyAndHoldDto, description: 'What buying at the start and holding would have given on the same candles' })
  buyAndHold: BuyAndHoldDto;
}
