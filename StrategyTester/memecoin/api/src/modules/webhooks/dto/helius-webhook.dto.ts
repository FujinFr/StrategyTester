// Helius "enhanced" webhook payload (https://www.helius.dev/docs/webhooks) — UNTRUSTED data:
// validate only the fields used. Log a real payload before trusting this shape.
// The body is a top-level array: the route will validate it with a ParseArrayPipe of HeliusEventDto.
import { Type } from 'class-transformer';
import { IsArray, IsNumber, IsString, ValidateNested } from 'class-validator';

export class HeliusNativeTransferDto {
  @IsString() fromUserAccount: string;
  @IsString() toUserAccount: string;
  @IsNumber() amount: number;
}

export class HeliusTokenTransferDto {
  @IsString() fromUserAccount: string;
  @IsString() toUserAccount: string;
  @IsString() mint: string;
  @IsNumber() tokenAmount: number;
}

export class HeliusEventDto {
  @IsString() signature: string;
  @IsString() feePayer: string;
  @IsNumber() timestamp: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => HeliusNativeTransferDto)
  nativeTransfers: HeliusNativeTransferDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => HeliusTokenTransferDto)
  tokenTransfers: HeliusTokenTransferDto[];
}
