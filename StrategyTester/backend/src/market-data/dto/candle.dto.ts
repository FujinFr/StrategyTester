import { ApiProperty } from '@nestjs/swagger';

export class CandleDto {
  @ApiProperty({ description: 'Unix seconds, UTC' })
  time: number;

  @ApiProperty()
  open: number;

  @ApiProperty()
  high: number;

  @ApiProperty()
  low: number;

  @ApiProperty()
  close: number;

  @ApiProperty()
  volume: number;
}
