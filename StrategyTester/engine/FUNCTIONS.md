# engine (C++) — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## include/engine_api.h — the C ABI, called by backend/ through koffi
- `run_backtest(candles, n, strategy_id, params, …)` — one full backtest from flat buffers; returns a code 0–4 ✅ → src/api.cpp

## src/bridge/api.cpp — the only file the backend talks to (through include/engine_api.h)
- `run_backtest(...)` — validates inputs, builds the strategy, runs, writes the flat outputs ✅
  - `std::make_unique<st::SmaCrossover>(fast, slow)` — strategy chosen by `switch (strategy_id)` ✅ → strategies/
  - `st::Backtest::run(candles, strat, capital, fee)` — the bar-by-bar loop ✅ → backtest.cpp

## src/core/backtest.cpp
- `Backtest::run(candles, strat, initialCapital, feeBps)` — replays the signals, opens/closes Long/Short, fees on entry AND exit ✅
  - `Strategy::next(candles, i)` — signal decided on data up to i ✅ → strategies/
  - `makeMetrics(metrics, equity, candles, trades)` — fills the 7 metrics ✅ → metrics.cpp

## src/core/metrics.cpp
- `makeMetrics(metrics, equity, candles, trades)` — total return, CAGR (365.25 d), max DD, win rate, profit factor, Sharpe (365 periods/yr) ✅

## src/indicators/sma/sma.cpp — kept for Voie A (SmaCrossover) and as the oracle of TA_SMA; new indicators come from TA-Lib
- `sma(series, i, period)` — simple moving average ending at i (generic: works on any series) ✅

## src/strategies/
- `Strategy::next(candles, i)` — pure virtual: the only contract the backtest sees ✅ (strategy.hpp)
- `SmaCrossover::next(candles, i)` — Long/Short/Flat on the fast/slow SMA cross, Flat during warm-up ✅ (sma_crossover/sma_crossover.cpp)
  - `getAllClosePricesOfCandles(candles, i)` — copies the closes up to i (O(n) per bar, known debt) ✅
  - `sma(...)` ✅ → indicators/sma/sma.cpp

## src/rules/ — Voie B AST nodes
- `ValueNode::eval(candles, i)` / `BoolNode::eval(candles, i)` — node value at bar i, const ✅ (node.hpp)
- `ValueNode::prepare(candles)` / `BoolNode::prepare(candles)` — fills caches, returns the lookback ✅ (node.hpp)
- values/const/const_node.cpp ✅
  - `ConstNode::eval` — the constant
- values/field/field_node.cpp ✅
  - `FieldNode::eval` — open/high/low/close/volume of bar i
- values/arith/arith_node.cpp ✅
  - `ArithNode::eval` — left op right; invalid division → NaN · `ArithNode::prepare` — max of both sides
- conditions/compare/compare_node.cpp ✅
  - `CompareNode::eval/prepare` — left vs right (Gt, Gte, Lt, Lte, Eq, Neq)
- conditions/cross/cross_node.cpp ✅
  - `CrossNode::eval/prepare` — crossed above/below ON bar i (lookback +1)
- conditions/between/between_node.cpp ✅
  - `BetweenNode::eval/prepare` — low ≤ value ≤ high (inclusive or not)
- conditions/trend/trend_node.cpp ✅
  - `TrendNode::eval/prepare` — rising/falling over N bars (lookback in series: sum)
- indicators/sma/sma_node.cpp ✅
- indicators/talib/talib_series.cpp ✅
  - `prepareTalibPeriodNode(source, candles, period, TA_fn, TA_fn_Lookback, cache)` — prepares the source, runs a single-series TA-Lib function on its defined bars, re-places output at outBegIdx; lookback = source + TA_xxx_Lookback(period)
- indicators/talib/talib_period_node.cpp ✅
  - `TalibPeriodNode(name, source, period, minPeriod, TA_fn, TA_fn_Lookback)` — base of single-series TA-Lib nodes; throws on null source or period out of [minPeriod, 100000]
  - `TalibPeriodNode::prepare` → prepareTalibPeriodNode · `TalibPeriodNode::eval` — reads the cache at bar i
- indicators/{sma,ema,rsi}/*_node.hpp ✅ — header-only subclasses of TalibPeriodNode
  - `SmaNode` (TA_SMA, period ≥ 1, lookback + period - 1) · `EmaNode` (TA_EMA, SMA seed, ≥ 1) · `RsiNode` (TA_RSI Wilder, ≥ 2, lookback + period)
- logic/and_or/and_or_node.cpp ✅
  - `AndOrNode::eval/prepare` — n-ary and/or (short-circuit in eval only)
- logic/not/not_node.cpp ✅
  - `NotNode::eval/prepare` — negation
  - every node ctor with children throws `std::invalid_argument` on a null child; `AndOrNode` also on < 2 operands ✅
- rule_strategy.cpp ✅
  - `RuleStrategy(long, short, candles)` — prepares both rules once, lookback = max; throws on null long rule or lookback ≥ candles.size()
  - `RuleStrategy::next(candles, i)` — warm-up → Flat · long&short → Flat · long → Long · short → Short; throws `logic_error` on other candles

## src/main.cpp
- `main(argc, argv)` — demo CLI through the C ABI ✅
  - `sideName(side)` — 1 → LONG, 2 → SHORT ✅
