// /watched-wallets (spec §10.6): the list and the detail need a session, POST and DELETE the admin token instead.
// One line per route, delegated to WalletsService.
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse,
  ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AdminGuard } from '../../../common/guards/admin.guard';
import { WithoutSession } from '../../session/decorators/without-session.decorator';
import { ListWalletsQueryDto, WalletDto } from '../dto/wallet.dto';
import { WatchedWalletDto, WatchedWalletPageDto } from '../dto/wallet-response.dto';
import { WalletsService } from '../services/wallets.service';

@ApiTags('Wallets')
@Controller('watched-wallets')
export class WalletsController {
  constructor(private readonly walletsService: WalletsService) {}

  @ApiOperation({ summary: 'Watched wallets, newest first, paginated by cursor' })
  @ApiOkResponse({ type: WatchedWalletPageDto })
  @ApiBadRequestResponse({ description: 'Invalid limit or cursor' })
  @Get()
  list(@Query() query: ListWalletsQueryDto): Promise<WatchedWalletPageDto> {
    return this.walletsService.list(query);
  }

  @ApiOperation({ summary: 'One wallet of the watch list, removed ones included (active: false)' })
  @ApiOkResponse({ type: WatchedWalletDto })
  @ApiBadRequestResponse({ description: 'The address is not a Solana address' })
  @ApiNotFoundResponse({ description: 'The address was never added' })
  @Get(':address')
  get(@Param() params: WalletDto): Promise<WatchedWalletDto> {
    return this.walletsService.get(params.address);
  }

  @ApiOperation({ summary: 'Start watching an address (a removed wallet is brought back)' })
  @ApiBearerAuth()
  @ApiCreatedResponse({ type: WatchedWalletDto })
  @ApiBadRequestResponse({ description: 'The address is not a Solana address' })
  @ApiUnauthorizedResponse({ description: 'Missing or wrong admin token' })
  @ApiConflictResponse({ description: 'The address is already watched' })
  @WithoutSession()
  @UseGuards(AdminGuard)
  @Post()
  watch(@Body() body: WalletDto): Promise<WatchedWalletDto> {
    return this.walletsService.watch(body.address);
  }

  @ApiOperation({ summary: 'Stop watching an address (the wallet is deactivated, not erased; removing it twice is fine)' })
  @ApiBearerAuth()
  @ApiNoContentResponse({ description: 'The wallet is no longer watched' })
  @ApiBadRequestResponse({ description: 'The address is not a Solana address' })
  @ApiUnauthorizedResponse({ description: 'Missing or wrong admin token' })
  @ApiNotFoundResponse({ description: 'The address was never added' })
  @WithoutSession()
  @UseGuards(AdminGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete(':address')
  unwatch(@Param() params: WalletDto): Promise<void> {
    return this.walletsService.unwatch(params.address);
  }
}
