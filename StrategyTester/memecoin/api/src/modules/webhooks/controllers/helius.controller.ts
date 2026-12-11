// POST /webhooks/helius: secret header checked in constant time (401, utils/timing-safe.ts),
// body validated (400), body size limit + dedicated rate limit on the route. No route yet.
import { Controller } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('Webhooks')
@Controller('webhooks')
export class HeliusController {}
