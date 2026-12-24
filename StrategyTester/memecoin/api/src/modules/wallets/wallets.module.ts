import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AdminGuard } from '../../common/guards/admin.guard';
import { TokensModule } from '../tokens/tokens.module';
import { TweetsModule } from '../tweets/tweets.module';
import { WalletTradesController } from './controllers/wallet-trades.controller';
import { WalletsController } from './controllers/wallets.controller';
import { WalletTrade, WalletTradeSchema } from './entities/wallet-trade.entity';
import { WatchedWallet, WatchedWalletSchema } from './entities/watched-wallet.entity';
import { WalletTradesRepository } from './repositories/wallet-trades.repository';
import { WalletsRepository } from './repositories/wallets.repository';
import { WalletTradesService } from './services/wallet-trades.service';
import { WalletsService } from './services/wallets.service';

/** The watch list: which wallets are followed (spec §10), and what they bought. */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WatchedWallet.name, schema: WatchedWalletSchema },
      { name: WalletTrade.name, schema: WalletTradeSchema },
    ]),
    TokensModule,
    TweetsModule,
  ],
  controllers: [WalletsController, WalletTradesController],
  providers: [WalletsService, WalletTradesService, WalletsRepository, WalletTradesRepository, AdminGuard],
})
export class WalletsModule {}
