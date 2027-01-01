// OPT-IN smoke test with a REAL Ollama: French sentence → POST /api/strategy/parse → POST /api/backtest/rule on frozen
// candles. Skipped unless OLLAMA_SMOKE=1, and its file name does not match jest's default testRegex, so
// `make test-backend` and the CI never run it. Run it with `make smoke-ollama` (needs OLLAMA_MODEL, optionally OLLAMA_URL).
// It measures, it does not gate: each sentence records its result, the report tells how well the AI does.
import fs from 'node:fs';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { loadEnv, type Env } from '../../src/config/env';
import { MAX_PARSE_ATTEMPTS } from '../../src/strategy/strategy.constants';
import { MARKET, createTestApp } from '../utils/test-app';
import { testEnv } from '../utils/test-env';
import { smokeCandles } from './ollama-smoke.candles';
import { SMOKE_CORPUS, type ISmokeSentence } from './ollama-smoke.corpus';
import { classifyParse, renderReport, summarize, type ISmokeRow } from './ollama-smoke.report';

const ENABLED = process.env.OLLAMA_SMOKE === '1';
const REPORT_DIR = path.resolve(__dirname, '../../smoke-reports'); // git-ignored
/** Left for the backtest once the parse has used its whole budget. */
const BACKTEST_MARGIN_MS = 60_000;
const SERVICE_UNAVAILABLE = 503;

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
  const budget = process.env.STRATEGY_PARSE_TIMEOUT_SECONDS;
  // through loadEnv: the same bounds as the real backend
  return loadEnv({
    ...Object.fromEntries(Object.entries(testEnv).map(([key, value]) => [key, String(value)])),
    OLLAMA_URL: process.env.OLLAMA_URL ?? 'http://localhost:11434',
    OLLAMA_MODEL: model,
    ...(budget && { STRATEGY_PARSE_TIMEOUT_SECONDS: budget }),
  });
}

const suite = ENABLED ? describe : describe.skip;

suite('Ollama smoke test (OLLAMA_SMOKE=1)', () => {
  let app: INestApplication;
  const env: Env = ENABLED ? smokeEnv() : testEnv;
  const rows: ISmokeRow[] = [];

  beforeAll(async () => {
    app = await createTestApp(env, smokeCandles());
  });
  afterAll(async () => {
    await app?.close();
    if (rows.length === 0) return;
    fs.mkdirSync(REPORT_DIR, { recursive: true });
    const date = new Date().toISOString();
    const file = path.join(REPORT_DIR, `ollama-smoke-${date.replace(/[:.]/g, '-')}.md`);
    fs.writeFileSync(file, renderReport(rows, { model: env.OLLAMA_MODEL, url: env.OLLAMA_URL, date }));
    process.stdout.write(`\n${summarize(rows)}\nrapport: ${file}\n`);
  });

  async function runSentence(sentence: ISmokeSentence): Promise<ISmokeRow> {
    const row: ISmokeRow = {
      id: sentence.id, text: sentence.text, parseStatus: 0, parseOutcome: 'error', jsonValid: false, attempts: null, parseMs: 0,
      backtestStatus: null, backtestOk: false, numTrades: null, expectedTypesPresent: null, detail: '',
    };
    const started = Date.now();
    const parsed = await request(app.getHttpServer()).post('/api/strategy/parse').send({ text: sentence.text });
    row.parseMs = Date.now() - started;
    row.parseStatus = parsed.status;
    const parseDetail = String(parsed.body?.detail ?? '');
    row.parseOutcome = classifyParse(parsed.status, parseDetail);
    if (parsed.status === 422) row.attempts = MAX_PARSE_ATTEMPTS; // the service only answers 422 once it used them all
    if (parsed.status !== 200) {
      row.detail = `parse ${parsed.status}: ${parseDetail}`;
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
  }, env.STRATEGY_PARSE_TIMEOUT_SECONDS * 1000 + BACKTEST_MARGIN_MS);

  it('the AI was available for at least one sentence (not every parse was a 503: absent, too slow or busy)', () => {
    expect(rows.some((r) => r.parseStatus !== SERVICE_UNAVAILABLE)).toBe(true);
  });
});
