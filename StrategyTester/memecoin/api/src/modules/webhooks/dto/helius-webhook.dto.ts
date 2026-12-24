// Helius "enhanced" webhook payload (https://www.helius.dev/docs/webhooks) — UNTRUSTED data:
// validate only the fields used. Log a real payload before trusting this shape.
// The body is a top-level array: the route will validate it with a ParseArrayPipe of HeliusEventDto.
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsInt, IsNumber, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';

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

export class HeliusRawTokenAmountDto {
  @ApiProperty({ minimum: 0, maximum: 255, description: 'Decimals of the token' })
  @IsInt()
  @Min(0)
  @Max(255)
  decimals: number;

  @ApiProperty({ description: 'Signed change in base units, as decimal text (exact)', example: '-1500000' })
  @Matches(/^-?\d{1,20}$/)
  tokenAmount: string;
}

export class HeliusTokenBalanceChangeDto {
  @ApiProperty({ description: 'Wallet that owns the token account' })
  @IsString()
  userAccount: string;

  @ApiProperty({ description: 'Token account whose balance changed' })
  @IsString()
  tokenAccount: string;

  @ApiProperty({ description: 'Base58 address of the token mint' })
  @IsString()
  mint: string;

  @ApiProperty({ type: () => HeliusRawTokenAmountDto, description: 'What the transaction changed in the token account' })
  @ValidateNested()
  @Type(() => HeliusRawTokenAmountDto)
  rawTokenAmount: HeliusRawTokenAmountDto;
}

export class HeliusAccountDataDto {
  @ApiProperty({ description: 'Address of the account' })
  @IsString()
  account: string;

  @ApiProperty({ description: 'Signed change of its SOL balance, in lamports, fee included' })
  @IsInt()
  nativeBalanceChange: number;

  @ApiProperty({ type: [HeliusTokenBalanceChangeDto], description: 'Changes of its token balances' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => HeliusTokenBalanceChangeDto)
  tokenBalanceChanges: HeliusTokenBalanceChangeDto[];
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

  // Optional: an event without them is queued all the same, and the worker marks its job as failed, where it can be seen.
  @ApiProperty({ required: false, minimum: 0, description: 'Fee of the transaction, in lamports' })
  @IsOptional()
  @IsInt()
  @Min(0)
  fee?: number;

  @ApiProperty({ required: false, type: [HeliusAccountDataDto], description: 'What the transaction changed in every account: exact amounts, read by the worker' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => HeliusAccountDataDto)
  accountData?: HeliusAccountDataDto[];
}
