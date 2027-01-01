// Response contract of POST /api/backtest/rule/follow.
import { ApiProperty } from '@nestjs/swagger';
import { ESide } from '../../engine/interfaces/engine.interface';
import { EquityPointDto, TradeDto } from './backtest-response.dto';

export class OpenPositionDto {
  @ApiProperty({ enum: ESide, enumName: 'ESide', description: 'Position direction' }) side: ESide;
  @ApiProperty({ description: 'Entry time, Unix seconds (UTC); may be before the rule was followed' }) entryTime: number;
  @ApiProperty({ description: 'Entry price, in quote currency, before slippage' }) entryPrice: number;
  @ApiProperty({ description: 'Return if it were closed now, in %, net of fees and slippage' }) returnPct: number;
}

export class FollowResponseDto {
  @ApiProperty({ description: 'Current price of the asset, in quote currency' }) price: number;
  @ApiProperty({ type: OpenPositionDto, nullable: true, description: 'Position held now, null when the rule is out of the market' })
  position: OpenPositionDto | null;
  @ApiProperty({ description: 'Return since the rule is followed, in %, as if the account had joined the position held at that moment' }) returnPct: number;
  @ApiProperty({ description: 'Return of buying at that moment and holding, in %' }) holdingPct: number;
  @ApiProperty({ type: [TradeDto], description: 'Trades closed since then, in chronological order' }) trades: TradeDto[];
  @ApiProperty({ type: [EquityPointDto], description: 'Equity since then, from 10,000, one point per candle, the last one still open' }) equity: EquityPointDto[];
  @ApiProperty({ type: [EquityPointDto], description: 'Equity of buying and holding, from 10,000, on the same candles' }) holdingEquity: EquityPointDto[];
}
