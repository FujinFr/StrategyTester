import { ApiProperty } from '@nestjs/swagger';

export class OpenInterestPointDto {
  @ApiProperty({ description: 'Start of the hour, Unix seconds (UTC)', example: 1798761600 })
  time: number;

  @ApiProperty({ description: 'Open positions in coins, one side only: there are as many longs as shorts', example: 31_250.4 })
  coins: number;

  @ApiProperty({ description: 'Mark price at the same moment, in USD', example: 87_432 })
  markPrice: number;
}

export class OpenInterestHistoryDto {
  @ApiProperty({ description: 'False when this server has no database: nothing is recorded, and nothing will be' })
  isRecording: boolean;

  @ApiProperty({ type: [OpenInterestPointDto], description: 'Oldest first, 90 days at most. An hour that was missed is absent' })
  points: OpenInterestPointDto[];
}
