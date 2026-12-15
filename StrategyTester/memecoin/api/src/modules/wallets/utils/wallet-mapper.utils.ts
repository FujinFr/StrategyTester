// Entity record → response DTO: dates as ISO strings.
import type { WatchedWalletDto } from '../dto/wallet-response.dto';
import type { IWalletRecord } from '../interfaces/wallet-records.interface';

export function toWalletDto(wallet: IWalletRecord): WatchedWalletDto {
  return {
    address: wallet.address,
    active: wallet.active,
    createdAt: wallet.createdAt.toISOString(),
    deactivatedAt: wallet.deactivatedAt === null ? null : wallet.deactivatedAt.toISOString(),
  };
}
