// Transport contract of /api/memecoin/tokens.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { TOKEN_STATUSES, type TokenStatus } from '../../../interfaces/memecoin.types';

export class MintParamsDto {
  // TODO validate with isAddress (@solana/addresses)
  @ApiProperty()
  @IsString()
  mint: string;
}

export class ListTokensQueryDto {
  @ApiPropertyOptional({ enum: TOKEN_STATUSES })
  @IsOptional()
  @IsIn(TOKEN_STATUSES)
  status?: TokenStatus;

  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 50 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit: number = 50;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  cursor?: string;
}
