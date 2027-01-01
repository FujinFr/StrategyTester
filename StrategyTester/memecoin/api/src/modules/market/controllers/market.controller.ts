// GET /market/hype, /market/metas and /market/returns: one line each, delegated to the services. Read-only.
import { Controller, Get, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HypeDto } from '../dto/market-response.dto';
import { MetasDto, MetasQueryDto } from '../dto/metas.dto';
import { ReturnsDto } from '../dto/returns-response.dto';
import { MarketService } from '../services/market.service';
import { MetasService } from '../services/metas.service';

@ApiTags('Market')
@Controller('market')
export class MarketController {
  constructor(
    private readonly marketService: MarketService,
    private readonly metasService: MetasService,
  ) {}

  @ApiOperation({ summary: 'Hype of the memecoin market, out of 100, compared with its own past' })
  @ApiOkResponse({ type: HypeDto })
  @ApiNotFoundResponse({ description: 'No hype computed yet' })
  @Get('hype')
  hype(): Promise<HypeDto> {
    return this.marketService.hype();
  }

  @ApiOperation({ summary: 'Themes of the moment: the words several creators put in the names of their new tokens' })
  @ApiOkResponse({ type: MetasDto })
  @ApiBadRequestResponse({ description: 'Hours other than 1, 6 or 24' })
  @Get('metas')
  metas(@Query() query: MetasQueryDto): Promise<MetasDto> {
    return this.metasService.metas(query.hours);
  }

  @ApiOperation({ summary: 'What the price of the tokens did after each verdict, over the last days' })
  @ApiOkResponse({ type: ReturnsDto })
  @ApiNotFoundResponse({ description: 'Nothing computed yet' })
  @Get('returns')
  returns(): Promise<ReturnsDto> {
    return this.marketService.returns();
  }
}
