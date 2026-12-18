// GET /tokens, /tokens/:mint, /tokens/:mint/history (spec §14): one line each, delegated to TokensService.
// /opportunities has no route yet.
import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HistoryQueryDto, ListTokensQueryDto, MintParamsDto } from '../dto/tokens.dto';
import { SnapshotPageDto, TokenDetailDto, TokenPageDto } from '../dto/tokens-response.dto';
import { TokensService } from '../services/tokens.service';

@ApiTags('Tokens')
@Controller('tokens')
export class TokensController {
  constructor(private readonly tokensService: TokensService) {}

  @ApiOperation({ summary: 'Tokens, newest first, paginated by cursor' })
  @ApiOkResponse({ type: TokenPageDto })
  @ApiBadRequestResponse({ description: 'Invalid status, limit or cursor' })
  @Get()
  list(@Query() query: ListTokensQueryDto): Promise<TokenPageDto> {
    return this.tokensService.list(query);
  }

  @ApiOperation({ summary: 'One token and its latest curve snapshot' })
  @ApiOkResponse({ type: TokenDetailDto })
  @ApiBadRequestResponse({ description: 'The mint is not a Solana address' })
  @ApiNotFoundResponse({ description: 'Unknown mint' })
  @Get(':mint')
  get(@Param() params: MintParamsDto): Promise<TokenDetailDto> {
    return this.tokensService.get(params.mint);
  }

  @ApiOperation({ summary: 'Curve snapshots of a token, oldest first by default (order=desc: newest first), paginated by cursor' })
  @ApiOkResponse({ type: SnapshotPageDto })
  @ApiBadRequestResponse({ description: 'Invalid mint, from, to, limit or cursor' })
  @ApiNotFoundResponse({ description: 'Unknown mint' })
  @Get(':mint/history')
  history(@Param() params: MintParamsDto, @Query() query: HistoryQueryDto): Promise<SnapshotPageDto> {
    return this.tokensService.history(params.mint, query);
  }
}
