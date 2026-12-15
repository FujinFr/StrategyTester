// Response contract of /api/memecoin/watched-wallets. Dates are ISO 8601 strings.
import { ApiProperty } from '@nestjs/swagger';

export class WatchedWalletDto {
  @ApiProperty({ description: 'Base58 address of the watched wallet (business key)' })
  address: string;

  @ApiProperty({ description: 'True while the wallet is watched, false once it was removed' })
  active: boolean;

  @ApiProperty({ format: 'date-time', description: 'Instant the wallet was first added to the watch list (ISO 8601)' })
  createdAt: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Instant the wallet was removed from the watch list (ISO 8601), null while it is watched' })
  deactivatedAt: string | null;
}

export class WatchedWalletPageDto {
  @ApiProperty({ type: () => [WatchedWalletDto], description: 'Watched wallets of this page, newest first (createdAt, then _id, descending)' })
  items: WatchedWalletDto[];

  @ApiProperty({ type: String, nullable: true, description: 'Opaque cursor of the next page, null on the last page' })
  nextCursor: string | null;
}
