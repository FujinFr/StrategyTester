import { Global, Module } from '@nestjs/common';
import { MarketDatabase } from './services/market-database.service';

/** The optional MongoDB of the market data: this service owns it, no other one reads it. */
@Global()
@Module({ providers: [MarketDatabase], exports: [MarketDatabase] })
export class DatabaseModule {}
