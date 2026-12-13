// Entity → response DTO. Dates leave as ISO strings; Decimal128 leave as strings: an on-chain u64 does not
// fit a JS number (precision is lost beyond 2^53), so the exact decimal text is the contract.
import type { CurveSnapshotDto, TokenDetailDto, TokenDto } from '../dto/tokens-response.dto';
import type { ISnapshotRecord, ITokenRecord } from '../interfaces/token-records.interface';

export function toTokenDto(token: ITokenRecord): TokenDto {
  return {
    mint: token.mint,
    name: token.name,
    symbol: token.symbol,
    creator: token.creator,
    createdAt: token.createdAt.toISOString(),
    status: token.status,
  };
}

export function toSnapshotDto(snapshot: ISnapshotRecord): CurveSnapshotDto {
  return {
    capturedAt: snapshot.capturedAt.toISOString(),
    virtualSolReserves: snapshot.virtualSolReserves.toString(),
    virtualTokenReserves: snapshot.virtualTokenReserves.toString(),
    realSolReserves: snapshot.realSolReserves.toString(),
    realTokenReserves: snapshot.realTokenReserves.toString(),
    isCurveComplete: snapshot.isCurveComplete,
  };
}

export function toTokenDetailDto(token: ITokenRecord, latest: ISnapshotRecord | null): TokenDetailDto {
  return { ...toTokenDto(token), latestSnapshot: latest === null ? null : toSnapshotDto(latest) };
}
