// All persistence of tokens. Read-only: the Rust worker is the only writer.
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { TokenStatus } from '../../../interfaces/memecoin.types';
import { Token } from '../entities/token.entity';

@Injectable()
export class TokensRepository {
  constructor(@InjectModel(Token.name) private readonly tokenModel: Model<Token>) {}

  async list(status: TokenStatus | undefined, limit: number, cursor: string | undefined): Promise<unknown[]> {
    throw new Error('TODO');
  }

  async findByMint(mint: string): Promise<unknown | undefined> {
    throw new Error('TODO');
  }

  async history(mint: string): Promise<unknown[]> {
    throw new Error('TODO');
  }
}
