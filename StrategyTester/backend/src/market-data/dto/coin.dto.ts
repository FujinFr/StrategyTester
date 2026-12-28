import { ApiProperty } from '@nestjs/swagger';

export class CoinDto {
  @ApiProperty({ description: 'Hyperliquid perp name', example: 'BTC' })
  coin: string;

  @ApiProperty({ description: 'Volume traded over the last 24 hours, in USD', example: 3087307218.32 })
  dayVolumeUsd: number;
}
