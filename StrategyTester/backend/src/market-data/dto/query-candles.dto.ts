import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt } from 'class-validator';

export class QueryCandlesDto {
  @ApiProperty({ description: 'Window start, Unix seconds (UTC), included' })
  @Type(() => Number)
  @IsInt()
  begin: number;

  @ApiProperty({ description: 'Window end, Unix seconds (UTC), included' })
  @Type(() => Number)
  @IsInt()
  end: number;
}
