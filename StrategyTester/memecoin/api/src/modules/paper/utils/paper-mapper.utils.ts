// Entity → response DTO. Dates leave as ISO strings; Decimal128 leave as strings (an on-chain u64 does not fit a JS
// number); a field that is absent leaves as null.
import type { Types } from 'mongoose';
import type { PositionDetailDto, PositionDto, TradeDto } from '../dto/paper-response.dto';
import type { IPositionRecord, ITradeRecord } from '../interfaces/paper-records.interface';

export function toPositionDto(position: IPositionRecord): PositionDto {
  return {
    id: position._id.toHexString(),
    mint: position.mint,
    status: position.status,
    openedAt: position.openedAt.toISOString(),
    closedAt: position.closedAt?.toISOString() ?? null,
    entrySolLamports: position.entrySolLamports.toString(),
    tokensQty: position.tokensQty.toString(),
    exitSolLamports: position.exitSolLamports?.toString() ?? null,
    exitReason: position.exitReason ?? null,
    decisionReasons: position.decisionReasons,
  };
}

export function toTradeDto(trade: ITradeRecord): TradeDto {
  return {
    id: trade._id.toHexString(),
    side: trade.side,
    at: trade.at.toISOString(),
    solLamports: trade.solLamports.toString(),
    tokens: trade.tokens.toString(),
    curveSnapshotAt: trade.curveSnapshotAt.toISOString(),
    reasons: trade.reasons,
  };
}

export function toPositionDetailDto(position: IPositionRecord, trades: ITradeRecord[]): PositionDetailDto {
  return { ...toPositionDto(position), trades: trades.map(toTradeDto) };
}

/** Exact integer of a Decimal128 holding a u64 amount. */
export function decimalToBigInt(amount: Types.Decimal128): bigint {
  return BigInt(amount.toString());
}
