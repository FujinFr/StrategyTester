// GET /opportunities (spec §14).
import { Controller, Get, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OpportunityPageDto } from '../dto/assessment-response.dto';
import { ListOpportunitiesQueryDto } from '../dto/tokens.dto';
import { OpportunitiesService } from '../services/opportunities.service';

@ApiTags('Opportunities')
@Controller('opportunities')
export class OpportunitiesController {
  constructor(private readonly opportunitiesService: OpportunitiesService) {}

  @ApiOperation({ summary: 'Tokens that passed the filters, with their score, latest verdict first, paginated by cursor' })
  @ApiOkResponse({ type: OpportunityPageDto })
  @ApiBadRequestResponse({ description: 'Invalid minScore, limit or cursor' })
  @Get()
  list(@Query() query: ListOpportunitiesQueryDto): Promise<OpportunityPageDto> {
    return this.opportunitiesService.list(query);
  }
}
