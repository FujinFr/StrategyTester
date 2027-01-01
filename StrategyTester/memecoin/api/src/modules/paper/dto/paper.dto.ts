// Transport contract of /api/memecoin/positions, /portfolio and /performance (query and path parameters).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsMongoId, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../../common/pagination/dto/page-query.dto';
import { PAPER_STRATEGIES, POSITION_STATUSES, type PaperStrategy, type PositionStatus } from '../../../interfaces/memecoin.types';

const STRATEGY_DOC = { enum: PAPER_STRATEGIES, default: 'baseline', description: 'Which simulated portfolio: baseline buys every new token, filtered the ones the filters approve' };

export class PaperStrategyQueryDto {
  @ApiPropertyOptional(STRATEGY_DOC)
  @IsOptional()
  @IsIn(PAPER_STRATEGIES)
  strategy: PaperStrategy = 'baseline';
}

export class ListPositionsQueryDto extends PageQueryDto {
  @ApiPropertyOptional(STRATEGY_DOC)
  @IsOptional()
  @IsIn(PAPER_STRATEGIES)
  strategy: PaperStrategy = 'baseline';

  @ApiPropertyOptional({ enum: POSITION_STATUSES, description: 'Only the positions in this status' })
  @IsOptional()
  @IsIn(POSITION_STATUSES)
  status?: PositionStatus;
}

export class PositionParamsDto {
  @ApiProperty({ example: '5f8f8c44b54764421b7156c3', description: 'Id of the paper position (24 hexadecimal characters)' })
  @IsMongoId()
  id: string;
}
