// POST /api/backtest/rule (Voie B, ADR-008): the rule travels as JSON TEXT, untouched; the C++ parses it.
import { ApiProperty } from '@nestjs/swagger';
import { IsByteLength, IsJSON, IsString, Matches } from 'class-validator';
import { MAX_RULE_BYTES } from '../../engine/interfaces/engine.interface';
import { BacktestMarketDto } from './backtest-market.dto';

export class CreateRuleBacktestDto extends BacktestMarketDto {
  /** UTF-8 bytes, not chars (mirror of kMaxRuleBytes); a NUL would truncate the C string at koffi.
   *  IsJSON = syntax only (object/array, not a primitive): malformed text is refused here, before koffi.
   *  The structure is NOT checked here: the C++ parser does it (schema validation = S7, ajv). */
  @ApiProperty({ description: 'Rule as JSON text conforming to schema/strategy-rule.schema.json; at most 64 KiB in UTF-8 bytes, no NUL character', maxLength: MAX_RULE_BYTES })
  @IsString()
  @IsByteLength(1, MAX_RULE_BYTES)
  @IsJSON()
  @Matches(/^[^\0]*$/, { message: 'ruleJson must not contain a NUL character' })
  ruleJson: string;
}
