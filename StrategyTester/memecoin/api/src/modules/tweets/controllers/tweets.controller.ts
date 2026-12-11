// POST /tweets/verify (admin, before buying), GET /tokens/:mint/tweet-verifications. No route yet.
import { Controller } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('Tweets')
@Controller()
export class TweetsController {}
