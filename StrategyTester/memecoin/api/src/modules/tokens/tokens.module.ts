import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TokensController } from './controllers/tokens.controller';
import { CurveSnapshot, CurveSnapshotSchema } from './entities/curve-snapshot.entity';
import { Token, TokenSchema } from './entities/token.entity';
import { TokensRepository } from './repositories/tokens.repository';
import { TokensService } from './services/tokens.service';

/** Tokens and their bonding-curve snapshots (read routes under /tokens). */
@Module({
  imports: [MongooseModule.forFeature([
    { name: Token.name, schema: TokenSchema },
    { name: CurveSnapshot.name, schema: CurveSnapshotSchema },
  ])],
  controllers: [TokensController],
  providers: [TokensService, TokensRepository],
})
export class TokensModule {}
