// Starting a mode already active → 409 Conflict.
import { Injectable } from '@nestjs/common';
import { PaperRepository } from '../repositories/paper.repository';

@Injectable()
export class PaperService {
  constructor(private readonly paperRepository: PaperRepository) {}

  async start(mode: 'paper_manual' | 'paper_auto'): Promise<void> { throw new Error('TODO'); }
  async stop(): Promise<void> { throw new Error('TODO'); }
}
