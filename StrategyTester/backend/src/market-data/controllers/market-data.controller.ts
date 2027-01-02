import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { CandleDto } from '../dto/candle.dto';
import { CoinDto } from '../dto/coin.dto';
import { OpenInterestHistoryDto } from '../dto/open-interest-history.dto';
import { QueryCandlesDto } from '../dto/query-candles.dto';
import { QueryOpenInterestDto } from '../dto/query-open-interest.dto';
import type { ICandle } from '../interfaces/candle.interface';
import type { ICoin } from '../interfaces/coin.interface';
import type { IOpenInterestHistory } from '../interfaces/open-interest.interface';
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

  @ApiOkResponse({ type: OpenInterestHistoryDto, description: 'The open positions of a coin, hour by hour, as this server recorded them' })
  @ApiServiceUnavailableResponse({ description: 'The database does not answer' })
  @Get('open-interest')
  findOpenInterestHistory(@Query() { coin }: QueryOpenInterestDto): Promise<IOpenInterestHistory> {
    return this.marketDataService.findOpenInterestHistory(coin);
  }
}
