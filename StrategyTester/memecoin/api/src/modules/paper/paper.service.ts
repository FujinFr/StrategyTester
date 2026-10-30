// Starting a mode already active → 409 Conflict.
import type { PaperRepository } from './paper.repository.js';

export class PaperService {
  constructor(private readonly paper: PaperRepository) {}

  async start(mode: 'paper_manual' | 'paper_auto'): Promise<void> { void [this.paper, mode]; throw new Error('TODO'); }
  async stop(): Promise<void> { throw new Error('TODO'); }
}
