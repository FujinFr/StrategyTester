// Size limit of a route that reads the request stream itself: Express's `json({ limit })` never sees it.
import type { RequestHandler } from 'express';

/** Refuses a body above `maxBytes`, or one whose size is not announced. Node itself holds a client to the size it announced. */
export function limitRawBody(maxBytes: number): RequestHandler {
  return (request, response, next) => {
    const isSizeUnknown: boolean = request.headers['transfer-encoding'] !== undefined;
    if (!isSizeUnknown && Number(request.headers['content-length'] ?? 0) <= maxBytes) return next();
    const status: number = isSizeUnknown ? 411 : 413;
    // the rest of the body is not read: the connection cannot serve another request
    response.status(status).set('Connection', 'close').type('application/problem+json')
      .send(JSON.stringify({ type: 'about:blank', title: isSizeUnknown ? 'Length Required' : 'Payload Too Large', status, instance: request.originalUrl }));
  };
}
