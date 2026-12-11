import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';

@Injectable()
export class PaperRepository {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async portfolio(): Promise<unknown> { throw new Error('TODO'); }
  async positions(open: boolean): Promise<unknown[]> { throw new Error('TODO'); }
  /** Strategy vs random baseline, with the "sample too small" flag (spec §12). */
  async performance(): Promise<unknown> { throw new Error('TODO'); }
  async setMode(mode: 'observation' | 'paper_manual' | 'paper_auto'): Promise<void> { throw new Error('TODO'); }
}
