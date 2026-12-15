import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AdminGuard } from '../../common/guards/admin.guard';
import { WalletsController } from './controllers/wallets.controller';
import { WatchedWallet, WatchedWalletSchema } from './entities/watched-wallet.entity';
import { WalletsRepository } from './repositories/wallets.repository';
import { WalletsService } from './services/wallets.service';

/** The watch list: which wallets are followed (spec §10). Their detected trades are not served yet. */
@Module({
  imports: [MongooseModule.forFeature([{ name: WatchedWallet.name, schema: WatchedWalletSchema }])],
  controllers: [WalletsController],
  providers: [WalletsService, WalletsRepository, AdminGuard],
})
export class WalletsModule {}
