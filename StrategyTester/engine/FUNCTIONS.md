# engine (C++) — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## include/engine_api.h — the C ABI, called by backend/ through koffi
- `run_backtest(candles, n, strategy_id, params, …)` — Voie A: one full backtest from flat buffers; returns a code 0–4 ✅ → src/bridge/api.cpp
- `run_backtest_rule(candles, n, rule_json, …, out_error, error_cap)` — contract v2 (Voie B): same buffers, strategy = rule JSON; code 0–5, message in out_error ✅ → src/bridge/api.cpp

## src/bridge/api.cpp — the only file the backend talks to (through include/engine_api.h)
- `run_backtest(...)` — builder = `switch (strategy_id)` → `SmaCrossover(fast, slow)` ✅
- `run_backtest_rule(...)` — builder = `parseRule(json)` → `RuleStrategy(long, short, candles)`; parser errors → ST_ERR_INVALID_RULE ✅
  - `runGuarded(candles, n, capital, fee, outputs, build, error)` — shared: validates, builds, runs, writes; every exception → code + message ✅
    - `toCandles(flat, n)` — 6×n doubles → Candle vector (size_t index); throws on non-finite field, time ∉ [0, 4e12], price ≤ 0, volume < 0, unsorted time ✅
    - `periodParam(value, name)` — Voie A param: finite integer in [1, 5000] else invalid_argument ✅
    - `st::Backtest::run(candles, strat, capital, fee)` — the bar-by-bar loop ✅ → backtest.cpp
    - `writeResult(res, expectedBars, outputs, error)` — equity (size checked = n, else code 4), trades (cut to max_trades, returnPct NET), 8 metrics; non-finite metric → code 3 ✅
  - `writeError(buf, cap, message)` — NUL-terminated, truncated copy into out_error ✅

## src/core/backtest.cpp
- `Backtest::run(candles, strat, initialCapital, feeBps)` — replays the signals, opens/closes Long/Short; fee per leg (closeFee + openFee), trades NET of fees (`feesPaid`, `entryNotional`); open position at the end liquidated WITH exit fee ✅
  - `Strategy::next(candles, i)` — signal decided on data up to i ✅ → strategies/
  - `makeMetrics(metrics, equity, candles, trades)` — fills the 7 metrics ✅ → metrics.cpp

## src/core/metrics.cpp
- `makeMetrics(metrics, equity, candles, const trades&)` — total return, CAGR (365.25 d), max DD vs the running peak, win rate = winners / all trades (a 0-net trade is not a winner; 0 if no trade), profit factor (0 if no loss), Sharpe (periodsPerYear(candles), rf 3 %) ✅
  - `periodsPerYear(candles)` — 365 days / median gap between candles (daily 365, 1h 8760); < 2 candles → 365 ✅

## src/indicators/ — one folder per indicator: Voie B ValueNodes computed by TA-Lib
- talib/talib_series.cpp ✅
  - `prepareTalibPeriodNode(source, candles, period, TA_fn, TA_fn_Lookback, cache)` — prepares the source, runs a single-series TA-Lib function on its defined bars, re-places output at outBegIdx; lookback = source + TA_xxx_Lookback(period)
  - `validateTalibPeriod(name, period, minPeriod)` — throws if period ∉ [minPeriod, kTalibMaxPeriod = 100000]; shared by both bases
  - `prepareTalibHlcNode(candles, period, TA_fn, TA_fn_Lookback, cache)` — runs a high/low/close TA-Lib function on the candles (leaf, no source), re-places output at outBegIdx; lookback = TA_xxx_Lookback(period)
- talib/talib_period_node.cpp ✅
  - `TalibPeriodNode(name, source, period, minPeriod, TA_fn, TA_fn_Lookback)` — base of single-series TA-Lib nodes; throws on null source, period checked by validateTalibPeriod
  - `TalibPeriodNode::prepare` → prepareTalibPeriodNode · `TalibPeriodNode::eval` — reads the cache at bar i
- talib/talib_hlc_node.cpp ✅
  - `TalibHlcNode(name, period, minPeriod, TA_fn, TA_fn_Lookback)` — base of high/low/close TA-Lib leaves (ATR, NATR, ADX, ADXR, CCI, WILLR, DX); period checked by validateTalibPeriod
  - `TalibHlcNode::prepare` → prepareTalibHlcNode · `TalibHlcNode::eval` — reads the cache at bar i
- atr/atr_node.hpp ✅ — `AtrNode(period)` (TA_ATR Wilder, ≥ 1, lookback = period; in price units)
- {natr,adx,adxr,cci,willr,dx}/*_node.hpp ✅ — same shape as AtrNode, subclasses of TalibHlcNode (no source)
- {sma,ema,rsi}/*_node.hpp ✅ — header-only subclasses of TalibPeriodNode
  - `SmaNode` (TA_SMA, period ≥ 1, lookback + period - 1) · `EmaNode` (TA_EMA, SMA seed, ≥ 1) · `RsiNode` (TA_RSI Wilder, ≥ 2, lookback + period)
- {wma,dema,tema,trima,kama,linearreg,stddev,max,min,sum,roc,rocp,mom,cmo,trix}/*_node.hpp ✅ — same shape, one TA_xxx each (min period = TA-Lib's)
  - `StddevNode` fixes nbDev = 1 through `detail::stddevOneDev` / `stddevOneDevLookback` (TA_STDDEV has an extra parameter)

## src/strategies/
- `Strategy::next(candles, i)` — pure virtual: the only contract the backtest sees ✅ (strategy.hpp)
- `SmaCrossover::next(candles, i)` — Long/Short/Flat on the fast/slow SMA cross, Flat during warm-up ✅ (sma_crossover/sma_crossover.cpp)
  - `sumOfCloses(candles, i, period)` — seed of the rolling sums, read in place (no copy) ✅

## src/rules/ — Voie B AST nodes
- `ValueNode::eval(candles, i)` / `BoolNode::eval(candles, i)` — node value at bar i, const ✅ (node.hpp)
- `BoolNode::defined(candles, i)` — false when a value read is NaN (default true); `isNumberAt(node, candles, i)` helper ✅ (node.hpp)
- `ValueNode::prepare(candles)` / `BoolNode::prepare(candles)` — fills caches, returns the lookback ✅ (node.hpp)
- values/const/const_node.cpp ✅
  - `ConstNode::eval` — the constant
- values/field/field_node.cpp ✅
  - `FieldNode::eval` — open/high/low/close/volume of bar i
- values/arith/arith_node.cpp ✅
  - `ArithNode::eval` — left op right; invalid division → NaN · `ArithNode::prepare` — max of both sides
- conditions/compare/compare_node.cpp ✅
  - `CompareNode::eval/prepare/defined` — left vs right (Gt, Gte, Lt, Lte, Eq, Neq); NaN → false for every op (Neq too)
- conditions/cross/cross_node.cpp ✅
  - `CrossNode::eval/prepare/defined` — crossed above/below ON bar i (lookback +1)
- conditions/between/between_node.cpp ✅
  - `BetweenNode::eval/prepare/defined` — low ≤ value ≤ high (inclusive or not)
- conditions/trend/trend_node.cpp ✅
  - `TrendNode::eval/prepare/defined` — rising/falling over N bars (lookback in series: sum)
- logic/and_or/and_or_node.cpp ✅
  - `AndOrNode::eval/prepare/defined` — n-ary and/or (short-circuit in eval only); defined = all operands defined
- logic/not/not_node.cpp ✅
  - `NotNode::eval/prepare/defined` — `defined && !eval`: never inverts an undefined (NaN) operand into true
  - every node ctor with children throws `std::invalid_argument` on a null child; `AndOrNode` also on < 2 operands ✅
- parser/rule_parser.cpp ✅ (nlohmann-json)
  - `parseRule(json)` — rule JSON (schema v1) → `ParsedRule{longRule, shortRule}` (short null if absent); throws `invalid_argument` "<json path>: <why>"
    - `parseBool(node, path)` — gt…neq, crosses_above/below, between (inclusive default true), rising/falling (lookback default 1), and/or (2–16), not
    - `parseValue(node, path)` — const, field, add/sub/mul/div, sma/ema/rsi/wma/dema/tema/trima/kama/linearreg/stddev/max/min/sum/roc/rocp/mom/cmo/trix (source default close), atr/natr/adx/adxr/cci/willr/dx (`hlcNode<Node>`, period only); schema types not built yet → "not implemented yet"
    - `periodOf` (integer in [1, 5000]) · `sourceOf` · `fieldOf` · `typeOf` · `member` · `withPath` (re-throws node ctor errors with the path)
    - `checkedTypeOf` + `requireOnlyKeys` — unknown key → error (schema additionalProperties false) · `DepthGuard` — nesting > 64 → error · `periodNode<Node>` — builder of every single-series, single-period indicator
- rule_strategy.cpp ✅
  - `RuleStrategy(long, short, candles)` — prepares both rules once, lookback = max; throws on null long rule or lookback ≥ candles.size()
  - `RuleStrategy::next(candles, i)` — warm-up → Flat · long&short → Flat · long → Long · short → Short; throws `logic_error` on other candles

## src/main.cpp
- `main(argc, argv)` — demo CLI through the C ABI ✅
  - `sideName(side)` — 1 → LONG, 2 → SHORT ✅
