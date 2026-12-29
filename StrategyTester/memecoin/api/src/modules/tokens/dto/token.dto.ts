// A token as every route serves it. In its own file: the verdict DTOs extend it, and the token detail holds a verdict.
import { ApiProperty } from '@nestjs/swagger';
import { TOKEN_STATUSES, type TokenStatus } from '../../../interfaces/memecoin.types';

export class TokenDto {
  @ApiProperty({ description: 'Base58 address of the token mint (business key)' })
  mint: string;

  @ApiProperty({ description: 'Display name of the token' })
  name: string;

  @ApiProperty({ description: 'Ticker symbol of the token' })
  symbol: string;

  @ApiProperty({ description: 'Base58 address of the wallet that created the token' })
  creator: string;

  @ApiProperty({ format: 'date-time', description: 'Instant the token was created on-chain (ISO 8601)' })
  createdAt: string;

  @ApiProperty({ enum: TOKEN_STATUSES, description: 'Where the token stands in the analysis pipeline' })
  status: TokenStatus;

  @ApiProperty({ type: Boolean, nullable: true, description: 'True when launched in Pump.fun\'s mayhem mode (as many tokens again are minted outside of the curve), null when unknown' })
  isMayhem: boolean | null;

  @ApiProperty({ type: String, nullable: true, description: 'X account named by the metadata of the token, lower case without @; written by its creator, it proves no link with the account. Null when they name none or were not read' })
  xHandle: string | null;
}
