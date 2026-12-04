import { Module } from '@nestjs/common';
import { StrategyController } from './controllers/strategy.controller';
import { RuleSchemaProvider } from './providers/rule-schema.provider';
import { StrategyParseService } from './services/strategy-parse.service';

/** POST /api/strategy/parse — orchestrates the local AI (Ollama) and validates its rule. */
@Module({
  controllers: [StrategyController],
  providers: [RuleSchemaProvider, StrategyParseService],
})
export class StrategyModule {}
