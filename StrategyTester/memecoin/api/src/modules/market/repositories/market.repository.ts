// All persistence of the market reports. Read-only: the Rust worker is the only writer.
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { CURRENT_HYPE, MarketHype } from '../entities/market-hype.entity';
import { CURRENT_RETURNS, ReturnReport } from '../entities/return-report.entity';
import type { IHypeRecord, IReturnReportRecord } from '../interfaces/market-records.interface';

@Injectable()
export class MarketRepository {
  constructor(
    @InjectModel(MarketHype.name) private readonly hypeModel: Model<IHypeRecord>,
    @InjectModel(ReturnReport.name) private readonly returnsModel: Model<IReturnReportRecord>,
  ) {}

  /** The worker's last report; null until its first one. */
  async hype(): Promise<IHypeRecord | null> {
    return this.hypeModel.findById(CURRENT_HYPE).lean<IHypeRecord>().exec();
  }

  /** The worker's last report on the prices after the verdicts; null until its first one. */
  async returns(): Promise<IReturnReportRecord | null> {
    return this.returnsModel.findById(CURRENT_RETURNS).lean<IReturnReportRecord>().exec();
  }
}
