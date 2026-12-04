import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';
import { MAX_STRATEGY_TEXT_LENGTH } from '../strategy.constants';

export class ParseStrategyDto {
  @ApiProperty({ description: 'The strategy in natural language', maxLength: MAX_STRATEGY_TEXT_LENGTH })
  @IsString()
  @Length(1, MAX_STRATEGY_TEXT_LENGTH)
  @Matches(/\S/, { message: 'text must not be blank' })
  text: string;
}
