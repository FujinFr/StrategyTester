// HTTP contract of POST /api/strategy/parse through the real Nest pipeline; Ollama is a mocked fetch.
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { ENV } from '../../src/config/config.constants';
import { configureApp } from '../../src/app.setup';
import { MAX_PARSE_ATTEMPTS, MAX_STRATEGY_TEXT_LENGTH } from '../../src/strategy/strategy.constants';
import { testEnv } from '../utils/test-env';

const valid = { version: 1, long: { type: 'gt', left: { type: 'sma', period: 10 }, right: { type: 'sma', period: 30 } } };

const reply = (content: string) => ({
  ok: true, status: 200,
  json: async () => ({ message: { role: 'assistant', content }, done: true }),
}) as Response;

describe('POST /api/strategy/parse', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ENV).useValue(testEnv).compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });
  afterAll(async () => { await app.close(); });
  afterEach(() => jest.restoreAllMocks());

  const post = (payload: object) => request(app.getHttpServer()).post('/api/strategy/parse').send(payload);

  it('answers 200 with the validated rule and the number of attempts', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(reply(JSON.stringify(valid)));
    const res = await post({ text: 'long when sma 10 is above sma 30' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ rule: valid, attempts: 1 });
  });

  it('answers 200 with attempts 2 when the AI repairs its first answer', async () => {
    jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(reply('{"version":1}'))
      .mockResolvedValueOnce(reply(JSON.stringify(valid)));
    const res = await post({ text: 'x' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ rule: valid, attempts: 2 });
  });

  it('accepts a text of exactly the maximum length', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(reply(JSON.stringify(valid)));
    expect((await post({ text: 'a'.repeat(MAX_STRATEGY_TEXT_LENGTH) })).status).toBe(200);
  });

  it.each([
    ['missing', {}],
    ['empty', { text: '' }],
    ['blank', { text: '   ' }],
    ['too long', { text: 'a'.repeat(MAX_STRATEGY_TEXT_LENGTH + 1) }],
    ['not a string', { text: 42 }],
  ])('answers 400 (engineCode -1) when text is %s, without calling the AI', async (_, payload) => {
    const spy = jest.spyOn(global, 'fetch');
    const res = await post(payload);
    expect(res.status).toBe(400);
    expect(res.body.engineCode).toBe(-1);
    expect(spy).not.toHaveBeenCalled();
  });

  it('answers 422 with the last schema error when the AI never produces a valid rule', async () => {
    const spy = jest.spyOn(global, 'fetch');
    for (let k = 0; k < MAX_PARSE_ATTEMPTS; k++) spy.mockResolvedValueOnce(reply('{"version":1}'));
    const res = await post({ text: 'x' });
    expect(res.status).toBe(422);
    expect(res.body.engineCode).toBe(-1);
    expect(res.body.detail).toMatch(/required property 'long'/);
  });

  it('answers 503 when Ollama is unreachable', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    const res = await post({ text: 'x' });
    expect(res.status).toBe(503);
    expect(res.body.engineCode).toBe(-1);
  });
});
