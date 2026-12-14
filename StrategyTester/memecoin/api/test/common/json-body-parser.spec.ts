// configureApp scopes a `json({ limit })` parser to the Helius route. Nest 11's ExpressAdapter only checks the
// parser's NAME ('jsonParser') to decide whether its own global one is already installed: if configureApp does
// not add a global parser itself, every POST outside Helius reaches its handler with `req.body === undefined`.
// No database: a throwaway controller echoes what it receives, behind the real configureApp.
import { Body, Controller, Post } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../../src/app.setup';

@Controller('echo')
class EchoController {
  @Post()
  echo(@Body() body: unknown): { body: unknown } {
    return { body };
  }
}

describe('configureApp: JSON body parsing', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ controllers: [EchoController] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('parses the JSON body of a POST outside the Helius route', async () => {
    const res = await request(app.getHttpServer()).post('/api/memecoin/echo').send({ hello: 'world', n: 1 });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ body: { hello: 'world', n: 1 } });
  });
});
