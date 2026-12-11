import { ApiProperty } from '@nestjs/swagger';

export class HeliusAcceptedDto {
  @ApiProperty({ description: 'Events newly queued for the worker', minimum: 0 })
  accepted: number;

  @ApiProperty({ description: 'Events already queued earlier (same transaction signature), ignored', minimum: 0 })
  duplicates: number;
}
