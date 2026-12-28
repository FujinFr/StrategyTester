import { Injectable } from '@nestjs/common';
import type { ICursor } from '../../../common/pagination/interfaces/cursor.interface';
import { decodeCursor, encodeCursor, splitPage } from '../../../common/pagination/utils/cursor.utils';
import type { HistoryQueryDto, ListTokensQueryDto } from '../dto/tokens.dto';
import type { AnnouncedXAccountDto, TokenCreatorDto } from '../dto/creator-response.dto';
import type { SnapshotPageDto, TokenDetailDto, TokenPageDto } from '../dto/tokens-response.dto';
import { TokenNotFoundError } from '../errors/tokens.errors';
import type { IAssessmentRecord } from '../interfaces/assessment-records.interface';
import type { IReputationRecord } from '../interfaces/reputation-records.interface';
import type { IAccountUse, ISnapshotRecord, ITimeRange, ITokenRecord } from '../interfaces/token-records.interface';
import { AssessmentsRepository } from '../repositories/assessments.repository';
import { ReputationsRepository } from '../repositories/reputations.repository';
import { TokensRepository } from '../repositories/tokens.repository';
import { toAssessmentDto } from '../utils/assessment-mapper.utils';
import { toTokenCreatorDto } from '../utils/creator-mapper.utils';
import { toSnapshotDto, toTokenDetailDto, toTokenDto } from '../utils/token-mapper.utils';
import { toRange } from '../utils/token-range.utils';

@Injectable()
export class TokensService {
  constructor(
    private readonly tokensRepository: TokensRepository,
    private readonly assessmentsRepository: AssessmentsRepository,
    private readonly reputationsRepository: ReputationsRepository,
  ) {}

  /** A page of tokens, newest first. 400 on a cursor that does not decode. */
  async list(query: ListTokensQueryDto): Promise<TokenPageDto> {
    const after: ICursor | undefined = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const rows: ITokenRecord[] = await this.tokensRepository.list(query.status, after, query.limit + 1);
    const { page, hasMore }: { page: ITokenRecord[]; hasMore: boolean } = splitPage(rows, query.limit);
    const last: ITokenRecord | undefined = page.at(-1);
    return { items: page.map(toTokenDto), nextCursor: hasMore && last ? encodeCursor(last.createdAt, last._id) : null };
  }

  /** The token, its latest curve snapshot and the latest verdict on it. 404 when the mint is unknown. */
  async get(mint: string): Promise<TokenDetailDto> {
    const token: ITokenRecord = await this.requireToken(mint);
    const [snapshot, assessment]: [ISnapshotRecord | null, IAssessmentRecord | null] = await Promise.all([
      this.tokensRepository.latestSnapshot(token._id),
      this.assessmentsRepository.findByMint(mint),
    ]);
    return toTokenDetailDto(token, snapshot, assessment === null ? null : toAssessmentDto(assessment));
  }

  /** Who created the token and what became of their other tokens, as far as the database goes back. 404 when the mint is unknown. */
  async creator(mint: string): Promise<TokenCreatorDto> {
    const token: ITokenRecord = await this.requireToken(mint);
    const [knownTokens, oldest, reputation, xAccount]: [number, Date | null, IReputationRecord | null, AnnouncedXAccountDto | null] = await Promise.all([
      this.tokensRepository.countByCreator(token.creator),
      this.tokensRepository.oldestCreation(),
      this.reputationsRepository.findByCreator(token.creator),
      this.announcedXAccount(token),
    ]);
    return toTokenCreatorDto(token.creator, knownTokens, oldest ?? token.createdAt, reputation, xAccount);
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

  private async announcedXAccount(token: ITokenRecord): Promise<AnnouncedXAccountDto | null> {
    if (!token.xAccount) {
      return null;
    }
    const others: IAccountUse = await this.tokensRepository.accountUseByOthers(token.xAccount, token.creator);
    return { handle: token.xAccount, otherCreators: others.creators, otherTokens: others.tokens };
  }

  private async requireToken(mint: string): Promise<ITokenRecord> {
    const token: ITokenRecord | null = await this.tokensRepository.findByMint(mint);
    if (token === null) {
      throw new TokenNotFoundError();
    }
    return token;
  }
}
