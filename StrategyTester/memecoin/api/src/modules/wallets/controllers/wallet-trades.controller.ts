// GET /wallet-trades (spec §10.6): what the watched wallets bought. Needs a session, like the watch list.
import { Controller, Get, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PageQueryDto } from '../../../common/pagination/dto/page-query.dto';
import { WalletTradePageDto } from '../dto/wallet-trade-response.dto';
import { WalletTradesService } from '../services/wallet-trades.service';

@ApiTags('Wallets')
@Controller('wallet-trades')
export class WalletTradesController {
  constructor(private readonly walletTradesService: WalletTradesService) {}

  @ApiOperation({ summary: 'Purchases of the watched wallets, newest first, with the verdicts on their tokens; a wallet no longer watched keeps its history' })
  @ApiOkResponse({ type: WalletTradePageDto })
  @ApiBadRequestResponse({ description: 'Invalid limit or cursor' })
  @Get()
  list(@Query() query: PageQueryDto): Promise<WalletTradePageDto> {
    return this.walletTradesService.list(query);
  }
}
