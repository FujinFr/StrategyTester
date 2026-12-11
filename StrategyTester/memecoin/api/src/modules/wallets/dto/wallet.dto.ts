import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class WalletDto {
  // TODO validate with isAddress (@solana/addresses)
  @ApiProperty()
  @IsString()
  address: string;
}
