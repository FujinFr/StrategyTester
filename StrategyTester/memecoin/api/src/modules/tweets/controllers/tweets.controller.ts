// Tweet verification (spec §10.6): asking needs the admin token, reading needs a session. Delegated to TweetsService.
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import {
  ApiAcceptedResponse, ApiBadRequestResponse, ApiBearerAuth, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AdminGuard } from '../../../common/guards/admin.guard';
import { WithoutSession } from '../../session/decorators/without-session.decorator';
import { MintParamsDto } from '../../tokens/dto/tokens.dto';
import { TweetVerificationDto, TweetVerificationListDto } from '../dto/tweets-response.dto';
import { TweetVerificationParamsDto, VerifyTweetDto } from '../dto/tweets.dto';
import { TweetsService } from '../services/tweets.service';

@ApiTags('Tweets')
@Controller()
export class TweetsController {
  constructor(private readonly tweetsService: TweetsService) {}

  @ApiOperation({ summary: 'Ask for the verification of a tweet; the worker answers later, follow it by its id (a report under 10 minutes old is served as it is)' })
  @ApiBearerAuth()
  @ApiAcceptedResponse({ type: TweetVerificationDto })
  @ApiBadRequestResponse({ description: 'The link is not a tweet, or the mint is not a Solana address' })
  @ApiUnauthorizedResponse({ description: 'Missing or wrong admin token' })
  @WithoutSession()
  @UseGuards(AdminGuard)
  @HttpCode(HttpStatus.ACCEPTED)
  @Post('tweets/verify')
  verify(@Body() body: VerifyTweetDto): Promise<TweetVerificationDto> {
    return this.tweetsService.verify(body);
  }

  @ApiOperation({ summary: 'One tweet verification' })
  @ApiOkResponse({ type: TweetVerificationDto })
  @ApiBadRequestResponse({ description: 'The id is not 24 hexadecimal characters' })
  @ApiNotFoundResponse({ description: 'Unknown verification' })
  @Get('tweets/verifications/:id')
  get(@Param() params: TweetVerificationParamsDto): Promise<TweetVerificationDto> {
    return this.tweetsService.get(params.id);
  }

  @ApiOperation({ summary: 'The last tweet verifications of a token, newest first (empty for an unknown mint)' })
  @ApiOkResponse({ type: TweetVerificationListDto })
  @ApiBadRequestResponse({ description: 'The mint is not a Solana address' })
  @Get('tokens/:mint/tweet-verifications')
  listByMint(@Param() params: MintParamsDto): Promise<TweetVerificationListDto> {
    return this.tweetsService.listByMint(params.mint);
  }
}
