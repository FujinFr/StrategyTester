// Transport contract of /api/memecoin/tokens and /opportunities (query and path parameters).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { PageQueryDto } from '../../../common/pagination/dto/page-query.dto';
import { IsIsoDateTime } from '../../../common/validators/is-iso-date-time.validator';
import { IsSolanaAddress } from '../../../common/validators/is-solana-address.validator';
import { HISTORY_ORDERS, TOKEN_STATUSES, type HistoryOrder, type TokenStatus } from '../../../interfaces/memecoin.types';

export class MintParamsDto {
  @ApiProperty({ description: 'Base58 address of the token mint (32 bytes)', example: 'So11111111111111111111111111111111111111112' })
  @IsSolanaAddress()
  mint: string;
}

export class ListTokensQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: TOKEN_STATUSES, description: 'Only the tokens in this analysis status' })
  @IsOptional()
  @IsIn(TOKEN_STATUSES)
  status?: TokenStatus;
}

export class ListOpportunitiesQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: Number, minimum: 0, maximum: 100, default: 0, description: 'Only the tokens with at least this score' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  minScore = 0;
}

export class HistoryQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ format: 'date-time', description: 'Only the snapshots captured at or after this instant (YYYY-MM-DDTHH:mm:ss[.sss] then Z or ±hh:mm)' })
  @IsOptional()
  @IsIsoDateTime()
  from?: string;

  @ApiPropertyOptional({ format: 'date-time', description: 'Only the snapshots captured at or before this instant (YYYY-MM-DDTHH:mm:ss[.sss] then Z or ±hh:mm)' })
  @IsOptional()
  @IsIsoDateTime()
  to?: string;

  @ApiPropertyOptional({ enum: HISTORY_ORDERS, default: 'asc', description: 'Sort direction on capturedAt: asc = oldest first, desc = newest first. The cursor continues in the same direction' })
  @IsIn(HISTORY_ORDERS)
  order: HistoryOrder = 'asc';
}
