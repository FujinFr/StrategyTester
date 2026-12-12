// OPT-IN smoke test with a REAL Ollama: French sentence → POST /api/strategy/parse → POST /api/backtest/rule on frozen
// candles. Skipped unless OLLAMA_SMOKE=1, and its file name does not match jest's default testRegex, so
// `make test-backend` and the CI never run it. Run it with `make smoke-ollama` (needs OLLAMA_MODEL, optionally OLLAMA_URL).
// It measures, it does not gate: each sentence records its result, the report tells how well the AI does.
import fs from 'node:fs';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { ENV } from '../../src/config/config.constants';
import type { Env } from '../../src/config/env';
import { MarketDataRepository } from '../../src/market-data/repositories/market-data.repository';
import { testEnv } from '../utils/test-env';
import { smokeCandles } from './ollama-smoke.candles';
import { SMOKE_CORPUS, type ISmokeSentence } from './ollama-smoke.corpus';
import { renderReport, summarize, type ISmokeRow } from './ollama-smoke.report';

const ENABLED = process.env.OLLAMA_SMOKE === '1';
const REPORT_DIR = path.resolve(__dirname, '../../smoke-reports'); // git-ignored
/** A parse may take its whole 90 s budget (MAX_PARSE_DURATION_MS) before the backtest runs. */
const PER_SENTENCE_TIMEOUT_MS = 150_000;
const SERVICE_UNAVAILABLE = 503;

const MARKET = { coin: 'BTC', initialCapital: 10_000, feeBps: 10, beginTime: 0, endTime: 2e9 };

/** Every node type present in a rule tree (the rule is plain JSON: objects with a "type", arrays, scalars). */
function collectTypes(node: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(node)) {
    node.forEach((child) => collectTypes(child, found));
  } else if (node !== null && typeof node === 'object') {
    const { type } = node as { type?: unknown };
    if (typeof type === 'string') found.add(type);
    Object.values(node).forEach((child) => collectTypes(child, found));
  }
  return found;
}

function smokeEnv(): Env {
  const model = process.env.OLLAMA_MODEL;
  if (!model) throw new Error('OLLAMA_MODEL is required for the smoke test (e.g. OLLAMA_MODEL=qwen3:30b-a3b)');
  return { ...testEnv, OLLAMA_URL: process.env.OLLAMA_URL ?? 'http://localhost:11434', OLLAMA_MODEL: model };
}

const suite = ENABLED ? describe : describe.skip;

suite('Ollama smoke test (OLLAMA_SMOKE=1)', () => {
  let app: INestApplication;
  const env: Env = ENABLED ? smokeEnv() : testEnv;
  const rows: ISmokeRow[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ENV).useValue(env)
      .overrideProvider(MarketDataRepository).useValue({ findCandles: async () => smokeCandles() })
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });
  afterAll(async () => {
    await app.close();
    if (rows.length === 0) return;
    fs.mkdirSync(REPORT_DIR, { recursive: true });
    const date = new Date().toISOString();
    const file = path.join(REPORT_DIR, `ollama-smoke-${date.replace(/[:.]/g, '-')}.md`);
    fs.writeFileSync(file, renderReport(rows, { model: env.OLLAMA_MODEL, url: env.OLLAMA_URL, date }));
    process.stdout.write(`\n${summarize(rows)}\nrapport: ${file}\n`);
  });

  async function runSentence(sentence: ISmokeSentence): Promise<ISmokeRow> {
    const row: ISmokeRow = {
      id: sentence.id, text: sentence.text, parseStatus: 0, jsonValid: false, attempts: 0, parseMs: 0,
      backtestStatus: null, backtestOk: false, numTrades: null, expectedTypesPresent: null, detail: '',
    };
    const started = Date.now();
    const parsed = await request(app.getHttpServer()).post('/api/strategy/parse').send({ text: sentence.text });
    row.parseMs = Date.now() - started;
    row.parseStatus = parsed.status;
    if (parsed.status !== 200) {
      row.detail = `parse ${parsed.status}: ${String(parsed.body?.detail ?? '')}`;
      return row;
    }
    row.jsonValid = true;
    row.attempts = parsed.body.attempts;
    const types = collectTypes(parsed.body.rule);
    row.expectedTypesPresent = sentence.expects.every((type) => types.has(type));

    const backtest = await request(app.getHttpServer()).post('/api/backtest/rule')
      .send({ ...MARKET, ruleJson: JSON.stringify(parsed.body.rule) });
    row.backtestStatus = backtest.status;
    row.backtestOk = backtest.status === 200;
    if (row.backtestOk) {
      row.numTrades = backtest.body.metrics.numTrades;
    } else {
      row.detail = `backtest ${backtest.status}: ${String(backtest.body?.detail ?? '')}`;
    }
    return row;
  }

  it.each(SMOKE_CORPUS)('$id', async (sentence) => {
    rows.push(await runSentence(sentence));
  }, PER_SENTENCE_TIMEOUT_MS);

  it('Ollama answered at least once (not every parse was a 503)', () => {
    expect(rows.some((r) => r.parseStatus !== SERVICE_UNAVAILABLE)).toBe(true);
  });
});
