// POST /api/backtest (Voie A), POST /api/backtest/rule (Voie B) and /rule/compare (the same rule on several coins).
import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiInternalServerErrorResponse, ApiOkResponse, ApiServiceUnavailableResponse, ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import type { IBacktestResult } from '../../engine/interfaces/engine.interface';
import { ComparisonRoute } from '../../common/decorators/comparison-route.decorator';
import { HeavyRoute } from '../../common/decorators/heavy-route.decorator';
import { BacktestService } from '../services/backtest.service';
import { BacktestResponseDto } from '../dto/backtest-response.dto';
import { CompareRuleDto } from '../dto/compare-rule.dto';
import { ComparisonResponseDto } from '../dto/comparison-response.dto';
import { CreateBacktestDto } from '../dto/create-backtest.dto';
import { CreateRuleBacktestDto } from '../dto/create-rule-backtest.dto';
import type { IComparison } from '../interfaces/comparison.interface';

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
  run(@Body() body: CreateBacktestDto): Promise<IBacktestResult> {
    const { coin, interval, beginTime, endTime, ...run } = body;
    return this.backtestService.run({ ...run, window: { coin, interval, begin: beginTime, end: endTime } });
  }

  @ApiOkResponse({ type: BacktestResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid body (engineCode -1) or invalid rule, with its JSON path (engineCode 5)' })
  @ApiInternalServerErrorResponse({ description: 'Engine error (engineCode 2, 3, 4)' })
  @ApiServiceUnavailableResponse({ description: 'Market data provider (Hyperliquid) unavailable' })
  @HttpCode(HttpStatus.OK)
  @Post('rule')
  runRule(@Body() body: CreateRuleBacktestDto): Promise<IBacktestResult> {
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
}
