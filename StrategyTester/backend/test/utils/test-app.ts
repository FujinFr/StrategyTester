// Shared setup of the e2e specs: the real Nest pipeline (AppModule + configureApp) with the env and, optionally,
// the market data and other providers replaced. One place instead of a copy per spec.
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { ENV } from '../../src/config/config.constants';
import type { Env } from '../../src/config/env';
import type { ICandle } from '../../src/market-data/interfaces/candle.interface';
import type { IFundingRate } from '../../src/market-data/interfaces/funding.interface';
import { FundingRepository } from '../../src/market-data/repositories/funding.repository';
import { MarketDataRepository } from '../../src/market-data/repositories/market-data.repository';
import { SessionService } from '../../src/session/services/session.service';

/** A provider to replace: `provide` is the injection token (a class), `useValue` its stand-in. */
export interface IProviderOverride {
  provide: unknown;
  useValue: unknown;
}

/** The market part shared by every backtest request of the tests (a Voie A or Voie B body spreads it). */
export const MARKET = { coin: 'BTC', initialCapital: 10_000, feeBps: 10, beginTime: 0, endTime: 2e9 };

/** An empty history: the reports say that the funding is not known. */
const NO_FUNDING: IFundingRate[] = [];

/**
 * The app, initialised. With `candles`, the market data repository returns them instead of the (absent) real
 * source, without any funding; `overrides` replaces any other provider (the AI, for instance). Every caller is signed in, unless
 * `signedIn` is false: the accounts service of `env` is then really asked.
 */
export async function createTestApp(
  env: Env,
  candles?: ICandle[],
  overrides: IProviderOverride[] = [],
  signedIn = true,
): Promise<INestApplication> {
  let builder: TestingModuleBuilder = Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ENV).useValue(env);
  if (candles) {
    builder = builder.overrideProvider(MarketDataRepository).useValue({ findCandles: async () => candles, findCandlesUpToNow: async () => candles })
      .overrideProvider(FundingRepository).useValue({ findRates: async () => NO_FUNDING });
  }
  if (signedIn) {
    builder = builder.overrideProvider(SessionService).useValue({ isSignedIn: async () => true });
  }
  for (const { provide, useValue } of overrides) {
    builder = builder.overrideProvider(provide).useValue(useValue);
  }
  const app = (await builder.compile()).createNestApplication({ logger: false });
  configureApp(app);
  return app.init();
}
