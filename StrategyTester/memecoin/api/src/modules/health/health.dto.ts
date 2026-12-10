// Response contract of GET /health: one schema per status code.
import { z } from 'zod';

export const HealthUpResponse = z.object({ ok: z.literal(true), db: z.literal('up') });
export const HealthDownResponse = z.object({ ok: z.literal(false), db: z.literal('down') });

export type HealthStatus = z.infer<typeof HealthUpResponse> | z.infer<typeof HealthDownResponse>;
