// Transport contract of /api/memecoin/tokens.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { TOKEN_STATUSES, type TokenStatus } from '../../../interfaces/memecoin.types';

export class MintParamsDto {
  // TODO validate with isAddress (@solana/addresses)
  @ApiProperty({ description: 'Base58 address of the token mint' })
  @IsString()
  mint: string;
}

export class ListTokensQueryDto {
  @ApiPropertyOptional({ enum: TOKEN_STATUSES, description: 'Only the tokens in this analysis status' })
  @IsOptional()
  @IsIn(TOKEN_STATUSES)
  status?: TokenStatus;

  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 50, description: 'Page size' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit: number = 50;

  @ApiPropertyOptional({ description: 'Opaque cursor returned by the previous page' })
  @IsOptional()
  @IsString()
  cursor?: string;
}
