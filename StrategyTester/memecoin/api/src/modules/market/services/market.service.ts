import { Injectable } from '@nestjs/common';
import type { HypeDto } from '../dto/market-response.dto';
import type { ReturnsDto } from '../dto/returns-response.dto';
import { HypeNotFoundError, ReturnsNotFoundError } from '../errors/market.errors';
import type { IHypeRecord, IReturnReportRecord } from '../interfaces/market-records.interface';
import { MarketRepository } from '../repositories/market.repository';
import { toHypeDto, toReturnsDto } from '../utils/market-mapper.utils';

@Injectable()
export class MarketService {
  constructor(private readonly marketRepository: MarketRepository) {}

  /** The hype as the worker last computed it. 404 before its first report. */
  async hype(): Promise<HypeDto> {
    const hype: IHypeRecord | null = await this.marketRepository.hype();
    if (hype === null) {
      throw new HypeNotFoundError();
    }
    return toHypeDto(hype);
  }

  /** What the price did after each verdict, as the worker last counted it. 404 before its first report. */
  async returns(): Promise<ReturnsDto> {
    const report: IReturnReportRecord | null = await this.marketRepository.returns();
    if (report === null) {
      throw new ReturnsNotFoundError();
    }
    return toReturnsDto(report);
  }
}
