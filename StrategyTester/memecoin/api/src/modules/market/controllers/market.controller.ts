// GET /market/hype: one line, delegated to MarketService. Read-only.
import { Controller, Get } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HypeDto } from '../dto/market-response.dto';
import { MarketService } from '../services/market.service';

@ApiTags('Market')
@Controller('market')
export class MarketController {
  constructor(private readonly marketService: MarketService) {}

  @ApiOperation({ summary: 'Hype of the memecoin market, out of 100, compared with its own past' })
  @ApiOkResponse({ type: HypeDto })
  @ApiNotFoundResponse({ description: 'No hype computed yet' })
  @Get('hype')
  hype(): Promise<HypeDto> {
    return this.marketService.hype();
  }
}
