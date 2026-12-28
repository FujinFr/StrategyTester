import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { CandleDto } from '../dto/candle.dto';
import { CoinDto } from '../dto/coin.dto';
import { QueryCandlesDto } from '../dto/query-candles.dto';
import type { ICandle } from '../interfaces/candle.interface';
import type { ICoin } from '../interfaces/coin.interface';
import { MarketDataService } from '../services/market-data.service';

@ApiTags('Market data')
@Controller('market-data')
export class MarketDataController {
  constructor(private readonly marketDataService: MarketDataService) {}

  @ApiOkResponse({ type: [CandleDto] })
  @ApiServiceUnavailableResponse({ description: 'Market data provider (Hyperliquid) unavailable' })
  @Get('candles')
  findCandles(@Query() query: QueryCandlesDto): Promise<ICandle[]> {
    return this.marketDataService.findCandles(query);
  }

  @ApiOkResponse({ type: [CoinDto], description: 'The coins that trade now, most traded first' })
  @ApiServiceUnavailableResponse({ description: 'Market data provider (Hyperliquid) unavailable' })
  @Get('coins')
  findCoins(): Promise<ICoin[]> {
    return this.marketDataService.findCoins();
  }
}
