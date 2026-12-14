import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { JOB_KINDS, JOB_STATUSES, type JobKind, type JobStatus } from '../../../interfaces/memecoin.types';

@Schema()
export class Job extends Document<any> {
  @Prop({ type: String, enum: JOB_KINDS, required: true, description: 'What the worker has to do with the payload' })
  kind: JobKind;

  @Prop({ type: String, required: true, unique: true, description: 'Signature of the on-chain transaction (idempotency key: one job per signature)' })
  signature: string;

  @Prop({ type: Object, required: true, description: 'The validated Helius event, as plain data' })
  payload: Record<string, unknown>;

  @Prop({ type: String, enum: JOB_STATUSES, default: 'pending', required: true, description: 'Where the job stands in the queue' })
  status: JobStatus;

  @Prop({ type: Date, default: () => new Date(), required: true, description: 'Instant the job was queued' })
  createdAt: Date;

  @Prop({ type: Number, default: 0, required: true, description: 'Number of times the worker has tried this job' })
  attempts: number;
}

export const JobSchema = SchemaFactory.createForClass(Job);
