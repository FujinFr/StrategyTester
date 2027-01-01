// POST /api/backtest (Voie A), POST /api/backtest/rule (Voie B), /rule/compare (the same rule on several coins)
// /rule/portfolio (several rules on the same coin)
// /rule/follow (what a rule did since an instant, up to now)
// and /dca (regular purchases, no strategy).
import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiInternalServerErrorResponse, ApiOkResponse, ApiServiceUnavailableResponse, ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ComparisonRoute } from '../../common/decorators/comparison-route.decorator';
import { HeavyRoute } from '../../common/decorators/heavy-route.decorator';
import { BacktestService } from '../services/backtest.service';
import { BacktestResponseDto } from '../dto/backtest-response.dto';
import { CompareRuleDto } from '../dto/compare-rule.dto';
import { ComparisonResponseDto } from '../dto/comparison-response.dto';
import { CreateBacktestDto } from '../dto/create-backtest.dto';
import { CreateRuleBacktestDto } from '../dto/create-rule-backtest.dto';
import { DcaDto } from '../dto/dca.dto';
import { DcaResponseDto } from '../dto/dca-response.dto';
import { FollowResponseDto } from '../dto/follow-response.dto';
import { FollowRuleDto } from '../dto/follow-rule.dto';
import { PortfolioResponseDto } from '../dto/portfolio-response.dto';
import { PortfolioRuleDto } from '../dto/portfolio-rule.dto';
import type { IBacktestReport } from '../interfaces/backtest.interface';
import type { IComparison } from '../interfaces/comparison.interface';
import type { IDcaReport } from '../interfaces/dca.interface';
import type { IFollowReport } from '../interfaces/follow.interface';
import type { IPortfolio } from '../interfaces/portfolio.interface';

@ApiTags('Backtest')
@ApiTooManyRequestsResponse({ description: 'Per-IP backtest limit reached (BACKTEST_RATE_LIMIT_PER_MIN), see Retry-After' })
@HeavyRoute()
@Controller('backtest')
export class BacktestController {
  constructor(private readonly backtestService: BacktestService) {}

  @ApiOkResponse({ type: BacktestResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid body (engineCode -1) or impossible value (engineCode 1)' })
  @ApiInternalServerErrorResponse({ description: 'Engine error (engineCode 2, 3, 4)' })
  @ApiServiceUnavailableResponse({ description: 'Market data provider (Hyperliquid) unavailable' })
  @HttpCode(HttpStatus.OK)
  @Post()
  run(@Body() body: CreateBacktestDto): Promise<IBacktestReport> {
    const { coin, interval, beginTime, endTime, ...run } = body;
    return this.backtestService.run({ ...run, window: { coin, interval, begin: beginTime, end: endTime } });
  }

  @ApiOkResponse({ type: BacktestResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid body (engineCode -1) or invalid rule, with its JSON path (engineCode 5)' })
  @ApiInternalServerErrorResponse({ description: 'Engine error (engineCode 2, 3, 4)' })
  @ApiServiceUnavailableResponse({ description: 'Market data provider (Hyperliquid) unavailable' })
  @HttpCode(HttpStatus.OK)
  @Post('rule')
  runRule(@Body() body: CreateRuleBacktestDto): Promise<IBacktestReport> {
    const { coin, interval, beginTime, endTime, ...rule } = body;
    return this.backtestService.runRule({ ...rule, window: { coin, interval, begin: beginTime, end: endTime } });
  }

  @ApiOkResponse({ type: ComparisonResponseDto, description: 'One result or one error per coin: 200 even when every coin has an error' })
  @ApiBadRequestResponse({ description: 'Invalid body (engineCode -1) or invalid rule, with its JSON path (engineCode 5)' })
  @ApiInternalServerErrorResponse({ description: 'Engine error (engineCode 2, 3, 4)' })
  @ApiServiceUnavailableResponse({ description: 'Market data provider (Hyperliquid) unavailable, or too slow for this many coins' })
  @HttpCode(HttpStatus.OK)
  @ComparisonRoute()
  @Post('rule/compare')
  compareRule(@Body() body: CompareRuleDto): Promise<IComparison> {
    const { interval, beginTime, endTime, ...rule } = body;
    return this.backtestService.compareRule({ ...rule, window: { interval, begin: beginTime, end: endTime } });
  }

  @ApiOkResponse({ type: PortfolioResponseDto, description: 'One result or one error per rule: 200 even when every rule has an error' })
  @ApiBadRequestResponse({ description: 'Invalid body, unknown coin or window without candles (engineCode -1)' })
  @ApiInternalServerErrorResponse({ description: 'Engine error (engineCode 2, 4)' })
  @ApiServiceUnavailableResponse({ description: 'Market data provider (Hyperliquid) unavailable' })
  @HttpCode(HttpStatus.OK)
  @ComparisonRoute()
  @Post('rule/portfolio')
  runPortfolio(@Body() body: PortfolioRuleDto): Promise<IPortfolio> {
    const { coin, interval, beginTime, endTime, ...portfolio } = body;
    return this.backtestService.runPortfolio({ ...portfolio, window: { coin, interval, begin: beginTime, end: endTime } });
  }

  @ApiOkResponse({ type: FollowResponseDto, description: 'Simulated: nothing is bought or sold. Funding is not counted' })
  @ApiBadRequestResponse({ description: 'Invalid body, unknown coin or candles no longer kept (engineCode -1), account wiped out (engineCode 1) or invalid rule (engineCode 5)' })
  @ApiInternalServerErrorResponse({ description: 'Engine error (engineCode 2, 3, 4)' })
  @ApiServiceUnavailableResponse({ description: 'Market data provider (Hyperliquid) unavailable' })
  @HttpCode(HttpStatus.OK)
  @Post('rule/follow')
  followRule(@Body() body: FollowRuleDto): Promise<IFollowReport> {
    const { coin, interval, ...rule } = body;
    return this.backtestService.followRule({ ...rule, market: { coin, interval } });
  }

  @ApiOkResponse({ type: DcaResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid body (engineCode -1)' })
  @ApiServiceUnavailableResponse({ description: 'Market data provider (Hyperliquid) unavailable' })
  @HttpCode(HttpStatus.OK)
  @Post('dca')
  runDca(@Body() body: DcaDto): Promise<IDcaReport> {
    const { coin, interval, beginTime, endTime, ...plan } = body;
    return this.backtestService.runDca({ ...plan, window: { coin, interval, begin: beginTime, end: endTime } });
  }
}
