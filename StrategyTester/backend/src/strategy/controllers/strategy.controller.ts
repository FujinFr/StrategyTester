// POST /api/strategy/parse (Voie B): text → validated rule, shown to the user before the backtest.
import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiOkResponse, ApiServiceUnavailableResponse, ApiTags, ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { HeavyRoute } from '../../common/decorators/heavy-route.decorator';
import { ParseStrategyDto } from '../dto/parse-strategy.dto';
import { ParsedRuleResponseDto } from '../dto/parsed-rule-response.dto';
import type { IParsedRule } from '../interfaces/strategy.interface';
import { StrategyParseService } from '../services/strategy-parse.service';

@ApiTags('Strategy')
@ApiTooManyRequestsResponse({ description: 'Per-IP heavy-route limit reached (shared with backtests, BACKTEST_RATE_LIMIT_PER_MIN), see Retry-After' })
@HeavyRoute()
@Controller('strategy')
export class StrategyController {
  constructor(private readonly strategyParseService: StrategyParseService) {}

  @ApiOkResponse({ type: ParsedRuleResponseDto })
  @ApiBadRequestResponse({ description: 'Missing, blank or too long text (engineCode -1)' })
  @ApiUnprocessableEntityResponse({ description: 'The AI produced no valid rule; detail = last schema error' })
  @ApiServiceUnavailableResponse({ description: 'Local AI (Ollama) unavailable, busy with another rule, or over the 90 s budget' })
  @HttpCode(HttpStatus.OK)
  @Post('parse')
  parse(@Body() body: ParseStrategyDto): Promise<IParsedRule> {
    return this.strategyParseService.parse(body.text);
  }
}
