// Transport contract of the tweet verification routes (request side).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsMongoId, IsOptional, IsString, MaxLength } from 'class-validator';
import { IsSolanaAddress } from '../../../common/validators/is-solana-address.validator';

export class VerifyTweetDto {
  @ApiProperty({ description: 'Link of the tweet to verify (x.com or twitter.com)', example: 'https://x.com/user/status/1234567890123456789', maxLength: 2048 })
  @IsString()
  @MaxLength(2048)
  url: string;

  @ApiPropertyOptional({ description: 'Base58 address of the token mint the tweet is about', example: 'So11111111111111111111111111111111111111112' })
  @IsOptional()
  @IsSolanaAddress()
  mint?: string;
}

export class TweetVerificationParamsDto {
  @ApiProperty({ description: 'Id of the verification (24 hexadecimal characters)', example: '5f8f8c44b54764421b7156c3' })
  @IsMongoId()
  id: string;
}
