// Transport contract of the tweet verification routes (request side). No route yet: the contract is already visible.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUrl, MaxLength } from 'class-validator';
import { IsSolanaAddress } from '../../../common/validators/is-solana-address.validator';

export class VerifyTweetDto {
  @ApiProperty({ description: 'URL of the tweet to verify (x.com or twitter.com, https)', example: 'https://x.com/user/status/1234567890123456789', maxLength: 2048 })
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(2048)
  url: string;

  @ApiPropertyOptional({ description: 'Base58 address of the token mint the tweet is about', example: 'So11111111111111111111111111111111111111112' })
  @IsOptional()
  @IsSolanaAddress()
  mint?: string;
}
