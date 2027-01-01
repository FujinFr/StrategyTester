import type { NextFunction, Request, Response } from 'express';
import { httpDuration } from './metrics';

/** Times every request, those refused by a guard included. */
export function httpMetrics(request: Request, response: Response, next: NextFunction): void {
  const stop = httpDuration.startTimer();
  // 'close' comes after 'finish', and alone when the caller left before the answer
  response.once('close', () => {
    stop({
      method: request.method,
      route: routeTemplate(request),
      status: response.writableFinished ? String(response.statusCode) : 'aborted',
    });
  });
  next();
}

/** The template, never the URL: each distinct value is a series Prometheus keeps, and a stranger chooses the URLs. */
function routeTemplate(request: Request): string {
  const route = request.route as { path?: unknown } | undefined;
  return typeof route?.path === 'string' ? route.path : 'unmatched';
}
