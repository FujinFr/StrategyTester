// Response contract of /api/memecoin/positions, /portfolio and /performance. Every lamport or token amount is a decimal STRING
// (a u64 does not fit a JS number); the PnL is a signed decimal string.
import { ApiProperty } from '@nestjs/swagger';
import {
  EXIT_REASONS, PAPER_STRATEGIES, POSITION_STATUSES, TRADE_SIDES, UNEVALUABLE_REASONS, type ExitReason, type PaperStrategy,
  type PositionStatus, type TradeSide, type UnevaluableReason,
} from '../../../interfaces/memecoin.types';

export class PositionDto {
  @ApiProperty({ example: '5f8f8c44b54764421b7156c3', description: 'Id of the paper position' })
  id: string;

  @ApiProperty({ description: 'Base58 address of the token mint the position is on' })
  mint: string;

  @ApiProperty({ enum: PAPER_STRATEGIES, description: 'The simulated portfolio the position belongs to' })
  strategy: PaperStrategy;

  @ApiProperty({ enum: POSITION_STATUSES, description: 'open, closed, or unevaluable when no price could be computed (never a price of 0)' })
  status: PositionStatus;

  @ApiProperty({ format: 'date-time', description: 'Instant the simulated entry was made (ISO 8601)' })
  openedAt: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Instant the position was closed (ISO 8601), null while open' })
  closedAt: string | null;

  @ApiProperty({ example: '1000000000', description: 'SOL paid at entry, in lamports (a u64 in plain digits; a stored value that is not a u64 is served as is, never rounded)' })
  entrySolLamports: string;

  @ApiProperty({ example: '35000000000000', description: 'Tokens received at entry, in smallest token units (a u64 in plain digits; a stored value that is not a u64 is served as is, never rounded)' })
  tokensQty: string;

  @ApiProperty({ type: String, nullable: true, example: '1200000000', description: 'SOL received at exit, in lamports (a u64 in plain digits; a stored value that is not a u64 is served as is, never rounded), null until the exit is computed' })
  exitSolLamports: string | null;

  @ApiProperty({ type: String, enum: EXIT_REASONS, nullable: true, description: 'Why the position was closed, null while open' })
  exitReason: ExitReason | null;

  @ApiProperty({ type: String, enum: UNEVALUABLE_REASONS, nullable: true, description: 'Why the sale has no price, null unless the position is unevaluable' })
  unevaluableReason: UnevaluableReason | null;

  @ApiProperty({ type: [String], description: 'The reasons the system gave for opening the position' })
  decisionReasons: string[];
}

export class TradeDto {
  @ApiProperty({ example: '5f8f8c44b54764421b7156c4', description: 'Id of the simulated trade' })
  id: string;

  @ApiProperty({ enum: TRADE_SIDES, description: 'buy at entry, sell at exit' })
  side: TradeSide;

  @ApiProperty({ format: 'date-time', description: 'Instant of the simulated execution (ISO 8601)' })
  at: string;

  @ApiProperty({ example: '1000000000', description: 'SOL spent (buy) or received (sell), in lamports (a u64 in plain digits; a stored value that is not a u64 is served as is, never rounded)' })
  solLamports: string;

  @ApiProperty({ example: '35000000000000', description: 'Tokens received (buy) or sold (sell), in smallest token units (a u64 in plain digits; a stored value that is not a u64 is served as is, never rounded)' })
  tokens: string;

  @ApiProperty({ format: 'date-time', description: 'capturedAt of the curve snapshot the price was computed on (ISO 8601): proves the simulated latency' })
  curveSnapshotAt: string;

  @ApiProperty({ type: [String], description: 'The reasons the system gave for this decision' })
  reasons: string[];
}

export class PositionDetailDto extends PositionDto {
  @ApiProperty({ type: () => [TradeDto], description: 'The decision journal of the position, oldest first (at, then _id)' })
  trades: TradeDto[];
}

export class PositionPageDto {
  @ApiProperty({ type: () => [PositionDto], description: 'Positions of this page, newest first (openedAt, then _id, descending)' })
  items: PositionDto[];

  @ApiProperty({ type: String, nullable: true, description: 'Opaque cursor of the next page, null on the last page' })
  nextCursor: string | null;
}

export class PortfolioDto {
  @ApiProperty({ example: '10000000000', description: 'Simulated starting capital, in lamports (u64 as a decimal string), from PAPER_INITIAL_CAPITAL_LAMPORTS' })
  initialCapitalLamports: string;

  @ApiProperty({ example: '-250000000', description: 'Realized PnL in lamports (signed decimal string): the sum of exit − entry over the closed positions that have both amounts. An unevaluable position never counts' })
  realizedPnlLamports: string;

  @ApiProperty({ example: 0, description: 'Closed positions left out of realizedPnlLamports because an amount is missing or not a u64: above 0, the PnL is partial' })
  skippedPositions: number;

  @ApiProperty({ description: 'Number of open positions' })
  openPositions: number;

  @ApiProperty({ description: 'Number of closed positions' })
  closedPositions: number;

  @ApiProperty({ description: 'Number of positions with no computable price' })
  unevaluablePositions: number;

  @ApiProperty({ type: String, nullable: true, description: 'Unrealized PnL: always null for now, it needs a current price of each open position, which is not computed yet' })
  unrealizedPnlLamports: string | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Maximum drawdown in percent: always null for now, it needs the equity over time, which is not computed yet' })
  maxDrawdownPct: number | null;
}

export class PerformanceDto {
  @ApiProperty({ format: 'date-time', description: 'Instant the results were computed: tells their age (ISO 8601). Refreshed every few minutes while paper trading runs' })
  computedAt: string;

  @ApiProperty({ example: '10000000000', description: 'Simulated starting capital the drawdown is computed from, in lamports (worker setting), as a decimal string' })
  initialCapitalLamports: string;

  @ApiProperty({ description: 'Positions bought and not sold yet' })
  openPositions: number;

  @ApiProperty({ description: 'Positions bought and sold: the only ones the results are computed on' })
  closedPositions: number;

  @ApiProperty({ description: 'Positions whose curve graduated before a sale: no price, counted apart' })
  graduatedPositions: number;

  @ApiProperty({ description: 'Positions whose sale had no price for any other reason' })
  unpricedPositions: number;

  @ApiProperty({ description: 'Stored positions nothing can be concluded from (missing field, unknown reason, curve states out of order); expect 0' })
  unreadablePositions: number;

  @ApiProperty({ description: 'Positions closed with a profit' })
  wins: number;

  @ApiProperty({ description: 'Positions closed with a loss (closed at exactly its cost: neither)' })
  losses: number;

  @ApiProperty({ example: '-250000000', description: 'Sum of received − spent over the closed positions, in lamports (signed), as a decimal string' })
  netPnlLamports: string;

  @ApiProperty({ type: Number, nullable: true, description: 'Wins over all closed positions, in basis points; null without a closed position' })
  winRateBps: number | null;

  @ApiProperty({ type: String, nullable: true, example: '-1200000', description: 'Average profit per closed position, in lamports (signed); null without a closed position, as a decimal string' })
  expectancyLamports: string | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Total won over total lost, in basis points (15000 = 1.5); null without a loss' })
  profitFactorBps: number | null;

  @ApiProperty({ example: '310000000', description: 'Largest fall of the realized capital from its peak, in lamports, as a decimal string' })
  maxDrawdownLamports: string;

  @ApiProperty({ description: 'Largest fall relative to its own peak, in basis points; above 10000 when the losses exceed the capital' })
  maxDrawdownBps: number;

  @ApiProperty({ example: '900000000', description: 'Most SOL committed at the same time in closed and open positions, at cost, in lamports, as a decimal string' })
  peakExposureLamports: string;

  @ApiProperty({ example: '200000000', description: 'SOL spent on the positions whose sale has no price, in lamports: the results say nothing about it, as a decimal string' })
  unresolvedLamports: string;

  @ApiProperty({ description: 'Fewer closed positions than minClosedPositions: conclude nothing' })
  isSampleTooSmall: boolean;

  @ApiProperty({ description: 'Closed positions needed before the results mean anything' })
  minClosedPositions: number;
}
