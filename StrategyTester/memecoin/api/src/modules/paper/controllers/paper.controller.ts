// GET /portfolio, /positions, /performance · POST /paper-trading/start|stop (admin). No route yet.
// Live updates later: Server-Sent Events (@Sse) + EventSource on the front.
import { Controller } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('Paper trading')
@Controller()
export class PaperController {}
