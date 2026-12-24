import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { JOB_KINDS, JOB_STATUSES, type JobKind, type JobStatus } from '../../../interfaces/memecoin.types';

/** How long a finished job stays readable. The purchases it gave are stored apart, and unique per transaction. */
const FINISHED_JOB_SECONDS = 7 * 24 * 60 * 60;

/** Written by the API, consumed by the Rust worker, which hides a taken job by pushing `nextAttemptAt` back. */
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

  @Prop({ type: Date, default: () => new Date(), required: true, description: 'Instant from which the worker may take the job (pushed back while it works)' })
  nextAttemptAt: Date;

  @Prop({ type: Date, default: null, description: 'Instant the worker finished or gave up; the job is erased 7 days later' })
  finishedAt: Date | null;

  @Prop({ type: String, default: null, description: 'Why the worker gave up, null otherwise' })
  error: string | null;
}

export const JobSchema = SchemaFactory.createForClass(Job);

JobSchema.index({ status: 1, nextAttemptAt: 1 }); // the worker's due jobs
JobSchema.index({ finishedAt: 1 }, { expireAfterSeconds: FINISHED_JOB_SECONDS }); // a pending job has no date: never erased
