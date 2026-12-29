// POST /webhooks/helius: secret header checked in constant time (401, HeliusAuthGuard), body validated (400),
// own body size limit (413, app.setup.ts), the global per-IP rate limit (429). 200 at once.
import { Body, Controller, HttpCode, HttpStatus, ParseArrayPipe, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiHeader, ApiOkResponse, ApiPayloadTooLargeResponse, ApiTags,
  ApiTooManyRequestsResponse, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { WithoutSession } from '../../session/decorators/without-session.decorator';
import { HeliusAcceptedDto } from '../dto/helius-accepted.dto';
import { HeliusEventDto } from '../dto/helius-webhook.dto';
import { HeliusAuthGuard } from '../guards/helius-auth.guard';
import { HeliusWebhookService } from '../services/helius-webhook.service';
import { HELIUS_BODY_LIMIT, HELIUS_ROUTE, WEBHOOKS_ROUTE } from '../webhooks.constants';

@ApiTags('Webhooks')
@Controller(WEBHOOKS_ROUTE)
export class HeliusController {
  constructor(private readonly heliusWebhookService: HeliusWebhookService) {}

  @ApiHeader({ name: 'Authorization', required: true, description: 'The authHeader configured on the Helius webhook, sent as is (no scheme)' })
  @ApiBody({ type: [HeliusEventDto], description: 'One Helius delivery: an array of enhanced transactions' })
  @ApiOkResponse({ type: HeliusAcceptedDto, description: 'Answered at once; the worker processes the queued events later. A duplicate is not an error.' })
  @ApiUnauthorizedResponse({ description: 'Authorization header absent or wrong' })
  @ApiBadRequestResponse({ description: 'The body is not a JSON array of valid events (nothing is queued)' })
  @ApiPayloadTooLargeResponse({ description: `Body over ${HELIUS_BODY_LIMIT}` })
  @ApiTooManyRequestsResponse({ description: 'Per-IP rate limit reached, see Retry-After' })
  @WithoutSession()
  @UseGuards(HeliusAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post(HELIUS_ROUTE)
  receive(@Body(new ParseArrayPipe({ items: HeliusEventDto, whitelist: true })) events: HeliusEventDto[]): Promise<HeliusAcceptedDto> {
    return this.heliusWebhookService.accept(events);
  }
}
