// Entity → response DTO. Dates leave as ISO strings; Decimal128 leave as strings (an on-chain u64 does not fit a JS
// number); a field that is absent leaves as null.
import { decimalToString } from '../../../utils/decimal128';
import type { PerformanceDto, PositionDetailDto, PositionDto, TradeDto } from '../dto/paper-response.dto';
import type { IPerformanceRecord, IPositionRecord, ITradeRecord } from '../interfaces/paper-records.interface';

export function toPositionDto(position: IPositionRecord): PositionDto {
  return {
    id: position._id.toHexString(),
    mint: position.mint,
    status: position.status,
    openedAt: position.openedAt.toISOString(),
    closedAt: position.closedAt?.toISOString() ?? null,
    entrySolLamports: decimalToString(position.entrySolLamports),
    tokensQty: decimalToString(position.tokensQty),
    exitSolLamports: position.exitSolLamports ? decimalToString(position.exitSolLamports) : null,
    exitReason: position.exitReason ?? null,
    unevaluableReason: position.unevaluableReason ?? null,
    decisionReasons: position.decisionReasons,
  };
}

export function toTradeDto(trade: ITradeRecord): TradeDto {
  return {
    id: trade._id.toHexString(),
    side: trade.side,
    at: trade.at.toISOString(),
    solLamports: decimalToString(trade.solLamports),
    tokens: decimalToString(trade.tokens),
    curveSnapshotAt: trade.curveSnapshotAt.toISOString(),
    reasons: trade.reasons,
  };
}

export function toPositionDetailDto(position: IPositionRecord, trades: ITradeRecord[]): PositionDetailDto {
  return { ...toPositionDto(position), trades: trades.map(toTradeDto) };
}

export function toPerformanceDto(report: IPerformanceRecord): PerformanceDto {
  return {
    computedAt: report.computedAt.toISOString(),
    initialCapitalLamports: decimalToString(report.initialCapitalLamports),
    openPositions: report.openPositions,
    closedPositions: report.closedPositions,
    graduatedPositions: report.graduatedPositions,
    unpricedPositions: report.unpricedPositions,
    unreadablePositions: report.unreadablePositions,
    wins: report.wins,
    losses: report.losses,
    netPnlLamports: decimalToString(report.netPnlLamports),
    winRateBps: report.winRateBps ?? null,
    expectancyLamports: report.expectancyLamports ? decimalToString(report.expectancyLamports) : null,
    profitFactorBps: report.profitFactorBps ?? null,
    maxDrawdownLamports: decimalToString(report.maxDrawdownLamports),
    maxDrawdownBps: report.maxDrawdownBps,
    peakExposureLamports: decimalToString(report.peakExposureLamports),
    unresolvedLamports: decimalToString(report.unresolvedLamports),
    isSampleTooSmall: report.isSampleTooSmall,
    minClosedPositions: report.minClosedPositions,
  };
}
