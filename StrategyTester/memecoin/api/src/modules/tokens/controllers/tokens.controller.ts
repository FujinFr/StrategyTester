// GET /tokens, /tokens/:mint, /tokens/:mint/history, /opportunities (spec §14). No route yet:
// each one will delegate to TokensService in a single line.
import { Controller } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('Tokens')
@Controller('tokens')
export class TokensController {}
