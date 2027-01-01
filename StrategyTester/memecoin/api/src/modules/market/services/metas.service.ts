import { Injectable } from '@nestjs/common';
import type { INamedToken } from '../../tokens/interfaces/token-records.interface';
import { AssessmentsRepository } from '../../tokens/repositories/assessments.repository';
import { TokensRepository } from '../../tokens/repositories/tokens.repository';
import type { MetasDto } from '../dto/metas.dto';
import { DOUBLED_PRICE_LAMPORTS, METAS_TTL_MS, type MetaWindow } from '../interfaces/metas.interface';
import { toMetasDto } from '../utils/market-mapper.utils';
import { toMetas } from '../utils/metas.utils';

const HOUR_MS = 3_600_000;

@Injectable()
export class MetasService {
  private readonly answers = new Map<MetaWindow, { metas: Promise<MetasDto>; expiresAt: number }>();

  constructor(
    private readonly tokensRepository: TokensRepository,
    private readonly assessmentsRepository: AssessmentsRepository,
  ) {}

  /** The themes of the tokens created over the last `hours`. Nothing is stored: the tokens are, so any past window can be counted again. */
  metas(hours: MetaWindow): Promise<MetasDto> {
    const known = this.answers.get(hours);
    if (known !== undefined && Date.now() < known.expiresAt) {
      return known.metas;
    }
    const metas: Promise<MetasDto> = this.compute(hours, new Date());
    this.answers.set(hours, { metas, expiresAt: Date.now() + METAS_TTL_MS });
    // a failure is not kept: the next visitor asks the database again
    metas.catch(() => {
      if (this.answers.get(hours)?.metas === metas) this.answers.delete(hours);
    });
    return metas;
  }

  private async compute(hours: MetaWindow, now: Date): Promise<MetasDto> {
    const since = new Date(now.getTime() - hours * HOUR_MS);
    const [tokens, pumpedByMint]: [INamedToken[], Map<string, boolean>] = await Promise.all([
      this.tokensRepository.namesSince(since),
      this.assessmentsRepository.curvesAbove(DOUBLED_PRICE_LAMPORTS, since),
    ]);
    return toMetasDto(toMetas(tokens, pumpedByMint), tokens.length, hours, now);
  }
}
