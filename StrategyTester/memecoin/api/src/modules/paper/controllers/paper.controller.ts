// GET /positions, /positions/:id, /portfolio, /performance (spec §14): one line each, delegated to PaperService. Read-only.
// POST /paper-trading/start|stop (admin) have no route yet.
// Live updates later: Server-Sent Events (@Sse) + EventSource on the front.
import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ListPositionsQueryDto, PaperStrategyQueryDto, PositionParamsDto } from '../dto/paper.dto';
import { PerformanceDto, PortfolioDto, PositionDetailDto, PositionPageDto } from '../dto/paper-response.dto';
import { PaperService } from '../services/paper.service';

@ApiTags('Paper trading')
@Controller()
export class PaperController {
  constructor(private readonly paperService: PaperService) {}

  @ApiOperation({ summary: 'Paper positions of one strategy, newest first, paginated by cursor' })
  @ApiOkResponse({ type: PositionPageDto })
  @ApiBadRequestResponse({ description: 'Invalid strategy, status, limit or cursor' })
  @Get('positions')
  list(@Query() query: ListPositionsQueryDto): Promise<PositionPageDto> {
    return this.paperService.list(query);
  }

  @ApiOperation({ summary: 'One paper position and its decision journal (trades)' })
  @ApiOkResponse({ type: PositionDetailDto })
  @ApiBadRequestResponse({ description: 'The id is not an ObjectId' })
  @ApiNotFoundResponse({ description: 'Unknown position' })
  @Get('positions/:id')
  get(@Param() params: PositionParamsDto): Promise<PositionDetailDto> {
    return this.paperService.get(params.id);
  }

  @ApiOperation({ summary: 'Simulated capital, realized PnL and positions by status, of one strategy' })
  @ApiOkResponse({ type: PortfolioDto })
  @ApiBadRequestResponse({ description: 'Unknown strategy' })
  @Get('portfolio')
  portfolio(@Query() query: PaperStrategyQueryDto): Promise<PortfolioDto> {
    return this.paperService.portfolio(query.strategy);
  }

  @ApiOperation({ summary: 'Results of the closed paper positions of one strategy: win rate, expectancy, profit factor, drawdown' })
  @ApiOkResponse({ type: PerformanceDto })
  @ApiBadRequestResponse({ description: 'Unknown strategy' })
  @ApiNotFoundResponse({ description: 'No result computed yet' })
  @Get('performance')
  performance(@Query() query: PaperStrategyQueryDto): Promise<PerformanceDto> {
    return this.paperService.performance(query.strategy);
  }
}
