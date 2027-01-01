import { ApiProperty } from '@nestjs/swagger';

export class CoinDto {
  @ApiProperty({ description: 'Hyperliquid perp name', example: 'BTC' })
  coin: string;

  @ApiProperty({ description: 'Volume traded over the last 24 hours, in USD; 0 when unknown', example: 3087307218.32 })
  dayVolumeUsd: number;

  @ApiProperty({ type: Number, nullable: true, description: 'Share of the position the longs pay to the shorts every hour; below zero the shorts pay', example: 0.0000125 })
  hourlyFundingRate: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Value of the open long positions (the short ones are worth the same), in USD', example: 2732362358.1 })
  openInterestUsd: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Price change over the last 24 hours, in %', example: -1.8 })
  dayChangePct: number | null;
}
