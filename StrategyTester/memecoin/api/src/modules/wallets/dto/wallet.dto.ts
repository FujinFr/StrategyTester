import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class WalletDto {
  // TODO validate with isAddress (@solana/addresses)
  @ApiProperty({ description: 'Base58 address of the wallet' })
  @IsString()
  address: string;
}
