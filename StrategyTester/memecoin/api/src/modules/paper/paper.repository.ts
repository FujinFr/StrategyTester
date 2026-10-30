import type { Database } from '../../db/database.js';

export class PaperRepository {
  constructor(private readonly db: Database) {}

  async portfolio(): Promise<unknown> { void this.db; throw new Error('TODO'); }
  async positions(open: boolean): Promise<unknown[]> { void open; throw new Error('TODO'); }
  /** Strategy vs random baseline, with the "sample too small" flag (spec §12). */
  async performance(): Promise<unknown> { throw new Error('TODO'); }
  async setMode(mode: 'observation' | 'paper_manual' | 'paper_auto'): Promise<void> { void mode; throw new Error('TODO'); }
}
