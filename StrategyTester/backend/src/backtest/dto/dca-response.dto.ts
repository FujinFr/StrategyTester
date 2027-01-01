// Response contract of POST /api/backtest/dca.
import { ApiProperty } from '@nestjs/swagger';
import { FundingDto } from './backtest-response.dto';

export class DcaOutcomeDto {
  @ApiProperty({ description: 'Value once everything is sold at the last close, costs paid, in quote currency' }) finalValue: number;
  @ApiProperty({ description: 'Final value against the total put in, in %' }) totalReturnPct: number;
  @ApiProperty({ type: Number, nullable: true, description: 'Money-weighted yearly return (each purchase counted from its own date), in %; null under 30 days' })
  annualReturnPct: number | null;
  @ApiProperty({ description: 'Furthest the position went below the money put in so far, in %' }) worstLossPct: number;
  @ApiProperty({ type: Number, nullable: true, description: 'Average price paid per unit, costs included; null when the costs took everything' })
  averagePrice: number | null;
}

export class DcaPointDto {
  @ApiProperty({ description: 'Candle time, Unix seconds (UTC)' }) time: number;
  @ApiProperty({ description: 'Money put in so far, in quote currency' }) invested: number;
  @ApiProperty({ description: 'Value of the position at the close of that candle, in quote currency' }) value: number;
}

export class DcaResponseDto {
  @ApiProperty({ description: 'Total put in, in quote currency' }) invested: number;
  @ApiProperty({ description: 'Number of purchases' }) purchases: number;
  @ApiProperty({ type: DcaOutcomeDto, description: 'The regular purchases' }) plan: DcaOutcomeDto;
  @ApiProperty({ type: DcaOutcomeDto, description: 'The same total put in on the first candle' }) lumpSum: DcaOutcomeDto;
  @ApiProperty({ type: [DcaPointDto], description: 'The regular purchases over time, one point per candle' }) curve: DcaPointDto[];
  @ApiProperty({ type: FundingDto, description: 'Estimated funding: strategy = the regular purchases, buyAndHold = the lump sum. The other figures do not count it' })
  funding: FundingDto;
}
