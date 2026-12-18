import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { ICursor } from '../../../common/pagination/interfaces/cursor.interface';
import { decodeCursor, encodeCursor, splitPage } from '../../../common/pagination/utils/cursor.utils';
import type { ListWalletsQueryDto } from '../dto/wallet.dto';
import type { WatchedWalletDto, WatchedWalletPageDto } from '../dto/wallet-response.dto';
import type { IWalletRecord } from '../interfaces/wallet-records.interface';
import { WalletsRepository } from '../repositories/wallets.repository';
import { toWalletDto } from '../utils/wallet-mapper.utils';

@Injectable()
export class WalletsService {
  constructor(private readonly walletsRepository: WalletsRepository) {}

  /** A page of the watched wallets, newest first. 400 on a cursor that does not decode. */
  async list(query: ListWalletsQueryDto): Promise<WatchedWalletPageDto> {
    const after: ICursor | undefined = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const rows: IWalletRecord[] = await this.walletsRepository.listActive(after, query.limit + 1);
    const { page, hasMore } = splitPage(rows, query.limit);
    const last: IWalletRecord | undefined = page.at(-1);
    return { items: page.map(toWalletDto), nextCursor: hasMore && last ? encodeCursor(last.createdAt, last._id) : null };
  }

  /** The wallet, removed ones included (flagged inactive). 404 when the address was never added. */
  async get(address: string): Promise<WatchedWalletDto> {
    const wallet: IWalletRecord | null = await this.walletsRepository.findByAddress(address);
    if (wallet === null) {
      throw new NotFoundException('Wallet not found');
    }
    return toWalletDto(wallet);
  }

  /** Starts watching an address. A removed wallet is brought back; 409 when it is already watched. */
  async watch(address: string): Promise<WatchedWalletDto> {
    const wallet: IWalletRecord | null =
      (await this.walletsRepository.reactivate(address)) ?? (await this.walletsRepository.insert(address));
    if (wallet === null) {
      throw new ConflictException('Wallet already watched');
    }
    return toWalletDto(wallet);
  }

  /** Stops watching an address. Removing a removed wallet is a no-op; 404 when the address was never added. */
  async unwatch(address: string): Promise<void> {
    const deactivated: boolean = await this.walletsRepository.deactivate(address);
    if (!deactivated && (await this.walletsRepository.findByAddress(address)) === null) {
      throw new NotFoundException('Wallet not found');
    }
  }
}
