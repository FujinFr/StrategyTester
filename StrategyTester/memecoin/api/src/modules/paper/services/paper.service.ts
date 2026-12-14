// Reads of the paper portfolio. Starting a mode already active → 409 Conflict (start/stop: later wave).
import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../config/env';
import { decodeCursor, encodeCursor, splitPage } from '../../tokens/utils/cursor.utils';
import type { ICursor } from '../../tokens/interfaces/token-records.interface';
import type { ListPositionsQueryDto } from '../dto/paper.dto';
import type { PortfolioDto, PositionDetailDto, PositionPageDto } from '../dto/paper-response.dto';
import type { IPositionRecord, IStatusCounts, ITradeRecord } from '../interfaces/paper-records.interface';
import { PaperRepository } from '../repositories/paper.repository';
import { decimalToBigInt, toPositionDetailDto, toPositionDto } from '../utils/paper-mapper.utils';

@Injectable()
export class PaperService {
  constructor(
    private readonly paperRepository: PaperRepository,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** A page of positions, newest first. 400 on a cursor that does not decode. */
  async list(query: ListPositionsQueryDto): Promise<PositionPageDto> {
    const after: ICursor | undefined = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const rows: IPositionRecord[] = await this.paperRepository.list(query.status, after, query.limit + 1);
    const { page, hasMore }: { page: IPositionRecord[]; hasMore: boolean } = splitPage(rows, query.limit);
    const last: IPositionRecord | undefined = page.at(-1);
    return { items: page.map(toPositionDto), nextCursor: hasMore && last ? encodeCursor(last.openedAt, last._id) : null };
  }

  /** The position and its decision journal. 404 when the id is unknown. */
  async get(id: string): Promise<PositionDetailDto> {
    const position: IPositionRecord | null = await this.paperRepository.findById(id);
    if (position === null) {
      throw new NotFoundException('Position not found');
    }
    const trades: ITradeRecord[] = await this.paperRepository.tradesOf(position._id);
    return toPositionDetailDto(position, trades);
  }

  /**
   * Initial capital, realized PnL and counts. The unrealized PnL and the drawdown need a current price / an equity
   * curve that nothing computes yet: they are null, not an invented number.
   */
  async portfolio(): Promise<PortfolioDto> {
    const [counts, realizedPnl]: [IStatusCounts, bigint] = await Promise.all([
      this.paperRepository.countByStatus(),
      this.realizedPnl(),
    ]);
    return {
      initialCapitalLamports: this.config.get('PAPER_INITIAL_CAPITAL_LAMPORTS', { infer: true }),
      realizedPnlLamports: realizedPnl.toString(),
      openPositions: counts.open,
      closedPositions: counts.closed,
      unevaluablePositions: counts.unevaluable,
      unrealizedPnlLamports: null,
      maxDrawdownPct: null,
    };
  }

  /** Σ (exit − entry) over the closed positions, in BigInt: a lamport amount is a u64, a JS number loses it beyond 2^53. */
  private async realizedPnl(): Promise<bigint> {
    let total = 0n;
    for await (const amounts of this.paperRepository.closedAmounts()) {
      total += decimalToBigInt(amounts.exitSolLamports) - decimalToBigInt(amounts.entrySolLamports);
    }
    return total;
  }

  async start(mode: 'paper_manual' | 'paper_auto'): Promise<void> { throw new Error('TODO'); }
  async stop(): Promise<void> { throw new Error('TODO'); }
}
