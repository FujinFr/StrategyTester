// Helius "enhanced" webhook payload (https://www.helius.dev/docs/webhooks) — UNTRUSTED data:
// validate only the fields used. Log a real payload before trusting this shape.
// The body is a top-level array: the route will validate it with a ParseArrayPipe of HeliusEventDto.
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsNumber, IsString, Length, ValidateNested } from 'class-validator';

export class HeliusNativeTransferDto {
  @ApiProperty({ description: 'Wallet the SOL was sent from' })
  @IsString()
  fromUserAccount: string;

  @ApiProperty({ description: 'Wallet the SOL was sent to' })
  @IsString()
  toUserAccount: string;

  @ApiProperty({ description: 'Amount transferred, in lamports' })
  @IsNumber()
  amount: number;
}

export class HeliusTokenTransferDto {
  @ApiProperty({ description: 'Wallet the tokens were sent from' })
  @IsString()
  fromUserAccount: string;

  @ApiProperty({ description: 'Wallet the tokens were sent to' })
  @IsString()
  toUserAccount: string;

  @ApiProperty({ description: 'Base58 address of the transferred token mint' })
  @IsString()
  mint: string;

  @ApiProperty({ description: 'Amount of tokens transferred' })
  @IsNumber()
  tokenAmount: number;
}

export class HeliusEventDto {
  @ApiProperty({ description: 'Signature of the transaction (idempotency key)', minLength: 1, maxLength: 128 })
  @IsString()
  @Length(1, 128)
  signature: string;

  @ApiProperty({ description: 'Wallet that paid the transaction fee' })
  @IsString()
  feePayer: string;

  @ApiProperty({ description: 'Unix timestamp of the transaction, in seconds' })
  @IsNumber()
  timestamp: number;

  @ApiProperty({ type: [HeliusNativeTransferDto], description: 'SOL transfers made by the transaction' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => HeliusNativeTransferDto)
  nativeTransfers: HeliusNativeTransferDto[];

  @ApiProperty({ type: [HeliusTokenTransferDto], description: 'Token transfers made by the transaction' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => HeliusTokenTransferDto)
  tokenTransfers: HeliusTokenTransferDto[];
}
