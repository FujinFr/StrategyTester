// Response contract of /api/memecoin/tokens. Every u64 amount is a decimal STRING (never a number).
import { ApiProperty } from '@nestjs/swagger';
import { AssessmentDto } from './assessment-response.dto';
import { TokenDto } from './token.dto';

export class CurveSnapshotDto {
  @ApiProperty({ format: 'date-time', description: 'Instant the bonding-curve state was read (ISO 8601)' })
  capturedAt: string;

  @ApiProperty({ example: '30000000000', description: 'Virtual SOL reserves of the curve, in lamports (a u64 in plain digits; a stored value that is not a u64 is served as is, never rounded)' })
  virtualSolReserves: string;

  @ApiProperty({ example: '1073000000000000', description: 'Virtual token reserves of the curve, in smallest token units (a u64 in plain digits; a stored value that is not a u64 is served as is, never rounded)' })
  virtualTokenReserves: string;

  @ApiProperty({ example: '0', description: 'Real SOL reserves held by the curve, in lamports (a u64 in plain digits; a stored value that is not a u64 is served as is, never rounded)' })
  realSolReserves: string;

  @ApiProperty({ example: '793100000000000', description: 'Real token reserves held by the curve, in smallest token units (a u64 in plain digits; a stored value that is not a u64 is served as is, never rounded)' })
  realTokenReserves: string;

  @ApiProperty({ description: 'True once the curve is completed and the token has graduated' })
  isCurveComplete: boolean;
}

export class TokenDetailDto extends TokenDto {
  @ApiProperty({ type: () => CurveSnapshotDto, nullable: true, description: 'Most recent bonding-curve snapshot, null when none was captured yet' })
  latestSnapshot: CurveSnapshotDto | null;

  @ApiProperty({ type: () => AssessmentDto, nullable: true, description: 'Latest verdict on the token, null when none was given yet' })
  assessment: AssessmentDto | null;
}

export class TokenPageDto {
  @ApiProperty({ type: () => [TokenDto], description: 'Tokens of this page, newest first (createdAt, then _id, descending)' })
  items: TokenDto[];

  @ApiProperty({ type: String, nullable: true, description: 'Opaque cursor of the next page, null on the last page' })
  nextCursor: string | null;
}

export class SnapshotPageDto {
  @ApiProperty({ type: () => [CurveSnapshotDto], description: 'Snapshots of this page, in capturedAt order: ascending by default, descending when order=desc' })
  items: CurveSnapshotDto[];

  @ApiProperty({ type: String, nullable: true, description: 'Opaque cursor of the next page, null on the last page' })
  nextCursor: string | null;
}
