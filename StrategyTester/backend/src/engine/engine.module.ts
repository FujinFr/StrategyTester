import { Module } from '@nestjs/common';
import { EngineService } from './services/engine.service';
import { NativeEngineProvider } from './providers/native-engine.provider';

/**
 * The C++ engine behind koffi. No controller: the engine has no HTTP surface of its own,
 * it is only reached through the backtest domain.
 */
@Module({
  providers: [NativeEngineProvider, EngineService],
  exports: [EngineService],
})
export class EngineModule {}
