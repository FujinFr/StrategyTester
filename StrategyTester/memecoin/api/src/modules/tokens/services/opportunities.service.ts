import { Injectable } from '@nestjs/common';
import type { ICursor } from '../../../common/pagination/interfaces/cursor.interface';
import { decodeCursor, encodeCursor, splitPage } from '../../../common/pagination/utils/cursor.utils';
import type { OpportunityPageDto } from '../dto/assessment-response.dto';
import type { ListOpportunitiesQueryDto } from '../dto/tokens.dto';
import type { IAssessmentRecord } from '../interfaces/assessment-records.interface';
import type { ITokenRecord } from '../interfaces/token-records.interface';
import { AssessmentsRepository } from '../repositories/assessments.repository';
import { TokensRepository } from '../repositories/tokens.repository';
import { toOpportunityDtos } from '../utils/assessment-mapper.utils';

@Injectable()
export class OpportunitiesService {
  constructor(
    private readonly assessmentsRepository: AssessmentsRepository,
    private readonly tokensRepository: TokensRepository,
  ) {}

  /** A page of scored tokens, latest verdict first. 400 on a cursor that does not decode. */
  async list(query: ListOpportunitiesQueryDto): Promise<OpportunityPageDto> {
    const after: ICursor | undefined = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const rows: IAssessmentRecord[] = await this.assessmentsRepository.listScored(query.minScore, after, query.limit + 1);
    const { page, hasMore }: { page: IAssessmentRecord[]; hasMore: boolean } = splitPage(rows, query.limit);
    const tokens: ITokenRecord[] = await this.tokensRepository.findByMints(page.map((assessment) => assessment.mint));
    const last: IAssessmentRecord | undefined = page.at(-1);
    return { items: toOpportunityDtos(page, tokens), nextCursor: hasMore && last ? encodeCursor(last.evaluatedAt, last._id) : null };
  }
}
