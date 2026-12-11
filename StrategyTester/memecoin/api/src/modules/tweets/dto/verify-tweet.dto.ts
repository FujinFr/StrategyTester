import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUrl } from 'class-validator';

export class VerifyTweetDto {
  @ApiProperty({ description: 'URL of the tweet to verify' })
  @IsUrl()
  url: string;

  @ApiPropertyOptional({ description: 'Mint of the token the tweet is about' })
  @IsOptional()
  @IsString()
  mint?: string;
}
