import { Injectable } from '@nestjs/common';
import type { PageQueryDto } from '../../../common/pagination/dto/page-query.dto';
import type { ICursor } from '../../../common/pagination/interfaces/cursor.interface';
import { decodeCursor, encodeCursor, splitPage } from '../../../common/pagination/utils/cursor.utils';
import type { IAssessmentRecord } from '../../tokens/interfaces/assessment-records.interface';
import type { ITokenRecord } from '../../tokens/interfaces/token-records.interface';
import { AssessmentsRepository } from '../../tokens/repositories/assessments.repository';
import { TokensRepository } from '../../tokens/repositories/tokens.repository';
import type { ITweetVerificationRecord } from '../../tweets/interfaces/tweet-records.interface';
import { TweetsRepository } from '../../tweets/repositories/tweets.repository';
import type { WalletTradePageDto } from '../dto/wallet-trade-response.dto';
import type { IWalletTradeRecord } from '../interfaces/wallet-trade-records.interface';
import { WalletTradesRepository } from '../repositories/wallet-trades.repository';
import { toWalletTradeDtos } from '../utils/wallet-trade-mapper.utils';

@Injectable()
export class WalletTradesService {
  constructor(
    private readonly tradesRepository: WalletTradesRepository,
    private readonly tokensRepository: TokensRepository,
    private readonly assessmentsRepository: AssessmentsRepository,
    private readonly tweetsRepository: TweetsRepository,
  ) {}

  /** A page of trades, newest first, each with what the system knows of its token. 400 on a cursor that does not decode. */
  async list(query: PageQueryDto): Promise<WalletTradePageDto> {
    const after: ICursor | undefined = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const rows: IWalletTradeRecord[] = await this.tradesRepository.list(after, query.limit + 1);
    const { page, hasMore }: { page: IWalletTradeRecord[]; hasMore: boolean } = splitPage(rows, query.limit);
    const mints: string[] = [...new Set(page.flatMap(({ mint }) => mint ?? []))];
    const [tokens, assessments, verifications]: [ITokenRecord[], IAssessmentRecord[], ITweetVerificationRecord[]] = await Promise.all([
      this.tokensRepository.findByMints(mints),
      this.assessmentsRepository.findByMints(mints),
      this.tweetsRepository.listByMints(mints),
    ]);
    const last: IWalletTradeRecord | undefined = page.at(-1);
    return {
      items: toWalletTradeDtos(page, tokens, assessments, verifications),
      nextCursor: hasMore && last ? encodeCursor(last.tradedAt, last._id) : null,
    };
  }
}
