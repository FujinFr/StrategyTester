// Response contract of GET /health: one class per status code (documentation only, see IHealthStatus).
import { ApiProperty } from '@nestjs/swagger';

export class HealthUpDto {
  @ApiProperty({ example: true })
  ok: true;

  @ApiProperty({ example: 'up' })
  db: 'up';
}

export class HealthDownDto {
  @ApiProperty({ example: false })
  ok: false;

  @ApiProperty({ example: 'down' })
  db: 'down';
}
