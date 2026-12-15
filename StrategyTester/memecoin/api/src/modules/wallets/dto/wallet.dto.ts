// Transport contract of /api/memecoin/watched-wallets (body, path and query parameters).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { IsSolanaAddress } from '../../../common/validators/is-solana-address.validator';

/** The body of POST and the path of GET/DELETE /:address: the same single field. */
export class WalletDto {
  @ApiProperty({ description: 'Base58 address of the wallet (32 bytes)', example: 'So11111111111111111111111111111111111111112' })
  @IsSolanaAddress()
  address: string;
}

export class ListWalletsQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 50, description: 'Page size' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit: number = 50;

  @ApiPropertyOptional({ description: 'Opaque cursor returned by the previous page (nextCursor)' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;
}
