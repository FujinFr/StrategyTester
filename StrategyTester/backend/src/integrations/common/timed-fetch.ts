// Shared by every integration: fetch, with its duration and outcome recorded for Prometheus.
import { outgoingDuration, timed } from '../../metrics/metrics';

/** `isOk`: an answer that is no failure of the service, 2xx unless told otherwise. */
export function timedFetch(url: URL | string, init: RequestInit, isOk: (response: Response) => boolean = ({ ok }) => ok): Promise<Response> {
  const host: string = new URL(url).host;
  return timed((outcome, seconds) => outgoingDuration.observe({ host, outcome }, seconds), () => fetch(url, init), (response) => (isOk(response) ? 'ok' : 'error'));
}
