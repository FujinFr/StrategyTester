// GET /health: 200 when the database answers, 503 when it does not (load balancers and
// orchestrators read the status code, not the body).
import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { HealthDownDto, HealthUpDto } from '../dto/health-response.dto';
import type { IHealthStatus } from '../interfaces/health.interface';
import { WithoutSession } from '../../session/decorators/without-session.decorator';
import { HealthService } from '../services/health.service';

@ApiTags('Health')
@WithoutSession()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @ApiOkResponse({ type: HealthUpDto })
  @ApiServiceUnavailableResponse({ type: HealthDownDto })
  @Get()
  async check(@Res({ passthrough: true }) response: Response): Promise<IHealthStatus> {
    const status: IHealthStatus = await this.healthService.check();
    response.status(status.ok ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return status;
  }
}
