// Transport contract of /api/memecoin/positions (query and path parameters).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsMongoId, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../../common/pagination/dto/page-query.dto';
import { POSITION_STATUSES, type PositionStatus } from '../../../interfaces/memecoin.types';

export class ListPositionsQueryDto extends PageQueryDto {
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
