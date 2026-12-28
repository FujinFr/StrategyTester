import { Injectable } from '@nestjs/common';
import type { HypeDto } from '../dto/market-response.dto';
import { HypeNotFoundError } from '../errors/market.errors';
import type { IHypeRecord } from '../interfaces/market-records.interface';
import { MarketRepository } from '../repositories/market.repository';
import { toHypeDto } from '../utils/market-mapper.utils';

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
}
