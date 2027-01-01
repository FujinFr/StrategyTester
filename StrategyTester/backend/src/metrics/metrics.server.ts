// GET /metrics on a port of its own: the public port never serves it, so it needs no session and nobody outside can read it.
import { createServer, type Server, type ServerResponse } from 'node:http';
import { Logger } from '@nestjs/common';
import { registry } from './metrics';

export function startMetricsServer(port: number, host: string): Server {
  return createServer((request, response) => {
    if (request.method !== 'GET' || request.url !== '/metrics') {
      response.writeHead(404).end();
      return;
    }
    void answer(response);
  })
    // a port already taken costs the measures, not the service
    .on('error', (error) => new Logger('Metrics').error(`/metrics is not served on ${host}:${port}: ${error.message}`))
    .listen(port, host);
}

async function answer(response: ServerResponse): Promise<void> {
  try {
    const text: string = await registry.metrics();
    response.writeHead(200, { 'Content-Type': registry.contentType }).end(text);
  } catch {
    response.writeHead(500).end();
  }
}
