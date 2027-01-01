// Contract of /api/memecoin/market/metas.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';
import { META_WINDOWS, type MetaWindow } from '../interfaces/metas.interface';

export class MetasQueryDto {
  @ApiPropertyOptional({ enum: META_WINDOWS, default: 24, description: 'Tokens created over the last N hours' })
  @IsOptional()
  @Type(() => Number)
  @IsIn(META_WINDOWS)
  hours: MetaWindow = 24;
}

export class MetaExampleDto {
  @ApiProperty({ description: 'Base58 address of the token mint' })
  mint: string;

  @ApiProperty({ example: 'Sad Frog', description: 'Display name of the token' })
  name: string;

  @ApiProperty({ example: 'FROG', description: 'Ticker symbol of the token' })
  symbol: string;
}

export class MetaDto {
  @ApiProperty({ example: 'frog', description: 'Word shared by the names, in lower case' })
  word: string;

  @ApiProperty({ example: 41, description: 'Tokens with this word in their name or symbol' })
  tokens: number;

  @ApiProperty({ example: 37, description: 'Distinct wallets that created them, 3 at least' })
  creators: number;

  @ApiProperty({ example: 12, description: 'Tokens whose curve was known at their last verdict: the others say nothing' })
  judged: number;

  @ApiProperty({ example: 4, description: 'Among those judged, the tokens whose price had at least doubled since their launch' })
  pumped: number;

  @ApiProperty({ type: () => [MetaExampleDto], description: 'Up to 3 tokens, the pumped ones first, then the newest' })
  examples: MetaExampleDto[];
}

export class MetasDto {
  @ApiProperty({ format: 'date-time', description: 'Instant of the count (ISO 8601): it is kept 5 minutes' })
  computedAt: string;

  @ApiProperty({ enum: META_WINDOWS, description: 'Hours covered' })
  hours: MetaWindow;

  @ApiProperty({ example: 18450, description: 'Tokens created over these hours' })
  tokens: number;

  @ApiProperty({ type: () => [MetaDto], description: 'Up to 50 themes, those with most pumped tokens first' })
  metas: MetaDto[];
}
