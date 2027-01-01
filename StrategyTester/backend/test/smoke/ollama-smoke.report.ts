// Report of the Ollama smoke test: one row per sentence, rendered as a Markdown table + a short summary.
export type TParseOutcome = 'valid' | 'invalid' | 'absent' | 'slow' | 'busy' | 'cut' | 'error';

/** The parse's status + detail → outcome. The 503 details are the ones of StrategyParseService. */
export function classifyParse(status: number, detail: string): TParseOutcome {
  if (status === 200) return 'valid';
  if (status === 422) return 'invalid';
  if (status !== 503) return 'error';
  if (/busy/i.test(detail)) return 'busy';
  if (/too slow/i.test(detail)) return 'slow';
  if (/cut short/i.test(detail)) return 'cut';
  return 'absent';
}

const OUTCOME_LABEL: Record<TParseOutcome, string> = {
  valid: 'valide', invalid: 'invalide (422)', absent: 'Ollama absent', slow: 'trop lent', busy: 'occupé', cut: 'réponse coupée', error: 'erreur',
};

export interface ISmokeRow {
  id: string;
  text: string;
  /** HTTP status of POST /api/strategy/parse (200, 422 = never valid in MAX_PARSE_ATTEMPTS, 503 = AI not available). */
  parseStatus: number;
  /** What the parse came to; a 503 is told apart by its detail: Ollama absent, too slow (time budget), busy, or its answer cut. */
  parseOutcome: TParseOutcome;
  /** True when the AI produced a rule that validates against the schema (status 200). */
  jsonValid: boolean;
  /** AI calls used (1 = first answer valid; MAX_PARSE_ATTEMPTS for a 422); null when a 503 says nothing about it. */
  attempts: number | null;
  /** Wall time of POST /api/strategy/parse, in ms. */
  parseMs: number;
  /** HTTP status of POST /api/backtest/rule; null when there was no rule to run. */
  backtestStatus: number | null;
  /** The engine ran the rule (status 200). */
  backtestOk: boolean;
  numTrades: number | null;
  /** The rule contains every node type the sentence is expected to produce. */
  expectedTypesPresent: boolean | null;
  /** Error detail of the first step that failed. */
  detail: string;
}

export interface ISmokeMeta {
  model: string;
  url: string;
  date: string;
}

const yesNo = (value: boolean | null): string => (value === null ? '—' : value ? 'oui' : 'non');
const cell = (text: string): string => text.replace(/\|/g, '\\|').replace(/\s+/g, ' ').slice(0, 160);

export function renderTable(rows: ISmokeRow[]): string {
  const header = '| # | phrase | parse | JSON valide | essais | durée (s) | backtest | trades | types attendus | détail |';
  const lines = rows.map((r, k) =>
    `| ${k + 1} | ${cell(r.id)} | ${OUTCOME_LABEL[r.parseOutcome]} | ${yesNo(r.jsonValid)} | ${r.attempts ?? '—'} | ${(r.parseMs / 1000).toFixed(1)} | ` +
    `${r.backtestStatus === null ? '—' : yesNo(r.backtestOk)} | ${r.numTrades ?? '—'} | ${yesNo(r.expectedTypesPresent)} | ${cell(r.detail)} |`);
  return [header, '|---|---|---|---|---|---|---|---|---|---|', ...lines].join('\n');
}

export function summarize(rows: ISmokeRow[]): string {
  const n = rows.length;
  const count = (predicate: (r: ISmokeRow) => boolean): number => rows.filter(predicate).length;
  const valid = count((r) => r.jsonValid);
  const first = count((r) => r.jsonValid && r.attempts === 1);
  const ran = count((r) => r.backtestOk);
  const traded = count((r) => (r.numTrades ?? 0) > 0);
  const understood = count((r) => r.expectedTypesPresent === true);
  const seconds = rows.map((r) => r.parseMs / 1000).sort((a, b) => a - b);
  const median = seconds[Math.floor(n / 2)] ?? 0;
  const total = seconds.reduce((a, b) => a + b, 0);
  return [
    `phrases: ${n}`,
    `JSON valide: ${valid}/${n} (dont du premier coup: ${first}) · invalide après les essais (422): ${count((r) => r.parseOutcome === 'invalid')}`,
    `IA indisponible (503): absent ${count((r) => r.parseOutcome === 'absent')} · trop lent ${count((r) => r.parseOutcome === 'slow')} · occupé ${count((r) => r.parseOutcome === 'busy')} · coupé ${count((r) => r.parseOutcome === 'cut')}`,
    `backtest OK: ${ran}/${n} · avec au moins 1 trade: ${traded}/${n}`,
    `types attendus présents: ${understood}/${valid}`,
    `durée du parse: médiane ${median.toFixed(1)} s · total ${total.toFixed(1)} s`,
  ].join('\n');
}

export function renderReport(rows: ISmokeRow[], meta: ISmokeMeta): string {
  return [
    '# Smoke test Ollama — texte → règle → backtest',
    '',
    `- date: ${meta.date}`,
    `- modèle: \`${meta.model}\` · url: \`${meta.url}\``,
    '',
    '```',
    summarize(rows),
    '```',
    '',
    renderTable(rows),
    '',
    '_Colonne « types attendus » : indice de lecture (le JSON contient les nœuds que la phrase appelle), pas un critère de réussite._',
    '',
  ].join('\n');
}
