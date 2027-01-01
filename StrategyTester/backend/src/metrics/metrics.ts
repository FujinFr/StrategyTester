// What Prometheus reads about this service. One registry per process: the integrations are plain functions, without injection.
import { collectDefaultMetrics, Histogram, Registry } from 'prom-client';

export const registry = new Registry();

/** Node itself: memory, CPU, event loop lag (a long synchronous call shows there). */
collectDefaultMetrics({ register: registry });

/** A page is answered in milliseconds, a comparison in seconds, the local AI in up to 90 s. */
const SECONDS_BUCKETS: number[] = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 90];

/** The count of each histogram also gives the requests per second and the error rate. */
export const httpDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'Time to answer a request, by route template and status ("aborted": the caller left first)',
  labelNames: ['method', 'route', 'status'] as const,
  buckets: SECONDS_BUCKETS,
  registers: [registry],
});

export const outgoingDuration = new Histogram({
  name: 'outgoing_request_duration_seconds',
  help: 'Time until the answer of another service (Hyperliquid, Ollama, accounts) starts, by host and outcome',
  labelNames: ['host', 'outcome'] as const,
  buckets: SECONDS_BUCKETS,
  registers: [registry],
});

export const engineDuration = new Histogram({
  name: 'engine_run_duration_seconds',
  help: 'Time spent in the C++ engine, waiting for a thread included, by contract function',
  labelNames: ['function', 'outcome'] as const,
  buckets: SECONDS_BUCKETS,
  registers: [registry],
});

/** `rejected`: the request was wrong, not the service. An error rate must not count it. */
export type Outcome = 'ok' | 'rejected' | 'error';

/** Runs `call` and records how long it took, whether it succeeds or throws. `judge` names an answer that did not throw. */
export async function timed<T>(observe: (outcome: Outcome, seconds: number) => void, call: () => Promise<T>, judge: (result: T) => Outcome): Promise<T> {
  const start: number = performance.now();
  let outcome: Outcome = 'error';
  try {
    const result: T = await call();
    outcome = judge(result);
    return result;
  } finally {
    observe(outcome, (performance.now() - start) / 1000);
  }
}
