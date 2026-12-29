// Response contract of GET /health: one class per status code (documentation only, see IHealthStatus).
import { ApiProperty } from '@nestjs/swagger';

export class HealthUpDto {
  @ApiProperty({ example: true, description: 'Always true when the database answers' })
  ok: true;

  @ApiProperty({ example: 'up', description: 'State of the database connection' })
  db: 'up';
}

export class HealthDownDto {
  @ApiProperty({ example: false, description: 'Always false when the database does not answer' })
  ok: false;

  @ApiProperty({ example: 'down', description: 'State of the database connection' })
  db: 'down';
}
