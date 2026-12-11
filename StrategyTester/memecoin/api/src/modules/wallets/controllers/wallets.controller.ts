// POST/DELETE /watched-wallets (admin), GET /wallet-trades (spec §10.6). No route yet.
import { Controller } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('Wallets')
@Controller()
export class WalletsController {}
