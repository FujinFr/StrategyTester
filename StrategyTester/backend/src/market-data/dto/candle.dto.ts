import { ApiProperty } from '@nestjs/swagger';

export class CandleDto {
  @ApiProperty({ description: 'Candle open time, Unix seconds (UTC)' })
  time: number;

  @ApiProperty({ description: 'Opening price, in quote currency' })
  open: number;

  @ApiProperty({ description: 'Highest price of the candle, in quote currency' })
  high: number;

  @ApiProperty({ description: 'Lowest price of the candle, in quote currency' })
  low: number;

  @ApiProperty({ description: 'Closing price, in quote currency' })
  close: number;

  @ApiProperty({ description: 'Traded volume over the candle, in base-asset units' })
  volume: number;
}
