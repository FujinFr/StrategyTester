// Reads of the paper portfolio. Starting a mode already active → 409 Conflict (start/stop: later wave).
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../config/env';
import type { ICursor } from '../../../common/pagination/interfaces/cursor.interface';
import { decodeCursor, encodeCursor, splitPage } from '../../../common/pagination/utils/cursor.utils';
import type { PaperStrategy } from '../../../interfaces/memecoin.types';
import type { ListPositionsQueryDto } from '../dto/paper.dto';
import type { PerformanceDto, PortfolioDto, PositionDetailDto, PositionPageDto } from '../dto/paper-response.dto';
import type { IPerformanceRecord, IPositionRecord, IRealizedPnl, IStatusCounts, ITradeRecord } from '../interfaces/paper-records.interface';
import { PerformanceNotFoundError, PositionNotFoundError } from '../errors/paper.errors';
import { PaperRepository } from '../repositories/paper.repository';
import { decimalToU64 } from '../../../utils/decimal128';
import { toPerformanceDto, toPositionDetailDto, toPositionDto } from '../utils/paper-mapper.utils';

@Injectable()
export class PaperService {
  private readonly logger = new Logger(PaperService.name);

  constructor(
    private readonly paperRepository: PaperRepository,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** A page of positions, newest first. 400 on a cursor that does not decode. */
  async list(query: ListPositionsQueryDto): Promise<PositionPageDto> {
    const after: ICursor | undefined = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const rows: IPositionRecord[] = await this.paperRepository.list(query.strategy, query.status, after, query.limit + 1);
    const { page, hasMore }: { page: IPositionRecord[]; hasMore: boolean } = splitPage(rows, query.limit);
    const last: IPositionRecord | undefined = page.at(-1);
    return { items: page.map(toPositionDto), nextCursor: hasMore && last ? encodeCursor(last.openedAt, last._id) : null };
  }

  /** The position and its decision journal. 404 when the id is unknown. */
  async get(id: string): Promise<PositionDetailDto> {
    const position: IPositionRecord | null = await this.paperRepository.findById(id);
    if (position === null) {
      throw new PositionNotFoundError();
    }
    const trades: ITradeRecord[] = await this.paperRepository.tradesOf(position._id);
    return toPositionDetailDto(position, trades);
  }

  /**
   * Initial capital, realized PnL and counts of one strategy: each starts with the whole capital. The unrealized PnL and the drawdown need a current price / an equity
   * curve that nothing computes yet: they are null, not an invented number.
   */
  async portfolio(strategy: PaperStrategy): Promise<PortfolioDto> {
    const [counts, realized]: [IStatusCounts, IRealizedPnl] = await Promise.all([
      this.paperRepository.countByStatus(strategy),
      this.realizedPnl(strategy),
    ]);
    return {
      initialCapitalLamports: this.config.get('PAPER_INITIAL_CAPITAL_LAMPORTS', { infer: true }),
      realizedPnlLamports: realized.total.toString(),
      skippedPositions: realized.skipped,
      openPositions: counts.open,
      closedPositions: counts.closed,
      unevaluablePositions: counts.unevaluable,
      unrealizedPnlLamports: null,
      maxDrawdownPct: null,
    };
  }

  /** Results of the closed positions, as the worker last computed them. 404 before its first report. */
  async performance(strategy: PaperStrategy): Promise<PerformanceDto> {
    const report: IPerformanceRecord | null = await this.paperRepository.performance(strategy);
    if (report === null) {
      throw new PerformanceNotFoundError();
    }
    return toPerformanceDto(report);
  }

  /**
   * Σ (exit − entry) over the closed positions, in BigInt: a lamport amount is a u64, a JS number loses it beyond 2^53.
   * A position whose amount is missing or not a u64 (a fraction, a negative) is counted in `skipped`, never guessed:
   * one bad document must not turn the whole portfolio into a 500.
   */
  private async realizedPnl(strategy: PaperStrategy): Promise<IRealizedPnl> {
    let total = 0n;
    let skipped = 0;
    for await (const amounts of this.paperRepository.closedAmounts(strategy)) {
      const entry: bigint | null = decimalToU64(amounts.entrySolLamports);
      const exit: bigint | null = decimalToU64(amounts.exitSolLamports);
      if (entry === null || exit === null) {
        skipped += 1;
        continue;
      }
      total += exit - entry;
    }
    if (skipped > 0) {
      this.logger.warn(`${skipped} closed position(s) left out of the realized PnL: an amount is missing or not a u64`);
    }
    return { total, skipped };
  }
}
