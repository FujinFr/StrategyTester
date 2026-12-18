// Transport contract of /api/memecoin/watched-wallets (body, path and query parameters).
import { ApiProperty } from '@nestjs/swagger';
import { PageQueryDto } from '../../../common/pagination/dto/page-query.dto';
import { IsSolanaAddress } from '../../../common/validators/is-solana-address.validator';

/** The body of POST and the path of GET/DELETE /:address: the same single field. */
export class WalletDto {
  @ApiProperty({ description: 'Base58 address of the wallet (32 bytes)', example: 'So11111111111111111111111111111111111111112' })
  @IsSolanaAddress()
  address: string;
}

/** limit + cursor, from the shared keyset pagination. */
export class ListWalletsQueryDto extends PageQueryDto {}
