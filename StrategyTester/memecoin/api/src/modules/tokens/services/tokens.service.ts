import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ICursor } from '../../../common/pagination/interfaces/cursor.interface';
import { decodeCursor, encodeCursor, splitPage } from '../../../common/pagination/utils/cursor.utils';
import { parseIsoDateTime } from '../../../common/validators/is-iso-date-time.validator';
import type { HistoryQueryDto, ListTokensQueryDto } from '../dto/tokens.dto';
import type { SnapshotPageDto, TokenDetailDto, TokenPageDto } from '../dto/tokens-response.dto';
import type { ISnapshotRecord, ITimeRange, ITokenRecord } from '../interfaces/token-records.interface';
import { TokensRepository } from '../repositories/tokens.repository';
import { toSnapshotDto, toTokenDetailDto, toTokenDto } from '../utils/token-mapper.utils';

@Injectable()
export class TokensService {
  constructor(private readonly tokensRepository: TokensRepository) {}

  /** A page of tokens, newest first. 400 on a cursor that does not decode. */
  async list(query: ListTokensQueryDto): Promise<TokenPageDto> {
    const after: ICursor | undefined = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const rows: ITokenRecord[] = await this.tokensRepository.list(query.status, after, query.limit + 1);
    const { page, hasMore } = splitPage(rows, query.limit);
    const last: ITokenRecord | undefined = page.at(-1);
    return { items: page.map(toTokenDto), nextCursor: hasMore && last ? encodeCursor(last.createdAt, last._id) : null };
  }

  /** The token and its latest curve snapshot. 404 when the mint is unknown. */
  async get(mint: string): Promise<TokenDetailDto> {
    const token: ITokenRecord = await this.requireToken(mint);
    return toTokenDetailDto(token, await this.tokensRepository.latestSnapshot(token._id));
  }

  /** The curve snapshots of a token, oldest first (`order=asc`, default) or newest first, within the optional [from, to]. 404 on an unknown mint, 400 on from > to or on a cursor of the other order. */
  async history(mint: string, query: HistoryQueryDto): Promise<SnapshotPageDto> {
    const range: ITimeRange = toRange(query);
    const after: ICursor | undefined = query.cursor === undefined ? undefined : decodeCursor(query.cursor, query.order);
    const token: ITokenRecord = await this.requireToken(mint);
    const rows: ISnapshotRecord[] = await this.tokensRepository.history(token._id, range, after, query.limit + 1, query.order);
    const { page, hasMore }: { page: ISnapshotRecord[]; hasMore: boolean } = splitPage(rows, query.limit);
    const last: ISnapshotRecord | undefined = page.at(-1);
    return { items: page.map(toSnapshotDto), nextCursor: hasMore && last ? encodeCursor(last.capturedAt, last._id, query.order) : null };
  }

  private async requireToken(mint: string): Promise<ITokenRecord> {
    const token: ITokenRecord | null = await this.tokensRepository.findByMint(mint);
    if (token === null) {
      throw new NotFoundException('Token not found');
    }
    return token;
  }
}

function toRange(query: HistoryQueryDto): ITimeRange {
  const range: ITimeRange = {};
  if (query.from !== undefined) range.from = toInstant('from', query.from);
  if (query.to !== undefined) range.to = toInstant('to', query.to);
  if (range.from && range.to && range.from > range.to) {
    throw new BadRequestException('from must not be after to');
  }
  return range;
}

/** The DTO already refused anything but the accepted form; this keeps an Invalid Date from ever reaching Mongo (CastError → 500). */
function toInstant(name: string, value: string): Date {
  const instant: Date | undefined = parseIsoDateTime(value);
  if (instant === undefined) {
    throw new BadRequestException(`${name} must be a valid date-time`);
  }
  return instant;
}
