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
  - `prepareTalibPeriodNode(source, candles, period, TA_fn, TA_fn_Lookback, cache)` — prepares the source, runs a single-series TA-Lib function on its defined bars, re-places output at outBegIdx; lookback = source + TA_xxx_Lookback(period) → `prepareSourcedTalib`
  - `prepareSourcedTalib(source, candles, ownLookback, cache, run)` — template skeleton of every sourced indicator (single- or multi-output): prepares the source, feeds TA-Lib its defined bars, keeps ONE output series; lookback = source + ownLookback
    - `definedSourceValues(source, candles, sourceLookback)` — the source's values from its lookback on; throws on a NaN after the warm-up
    - `scatterTalibOutput(cache, offset, outBegIdx, outNbElement, out)` — re-places TA-Lib's packed output at candle offset + outBegIdx + k
    - `checkedTalibLookback(lookback, what)` — TA_xxx_Lookback returns -1 on bad parameters → throws · `requireTalibSuccess(code, what)` — throws unless TA_SUCCESS · `ensureTalibInitialized()` — TA_Initialize once per process
  - `validateTalibPeriod(name, period, minPeriod)` — throws if period ∉ [minPeriod, kTalibMaxPeriod = 100000]; shared by both bases
  - `validateTalibPositive(name, value, upper)` — throws if value is not finite or ∉ ]0, upper]; the one body behind the two checks below
  - `validateTalibWidth(name, value)` — `validateTalibPositive` with `kMaxPositiveNumber` = 1000 (schema positiveNumber; BbandsNode stddev, parser bound)
  - `kMaxUnitStep` = 1 — upper bound of SAR's acceleration / maximum (schema maximum 1; `SarNode` calls `validateTalibPositive(…, kMaxUnitStep)`)
  - `CandleColumns candleColumns(candles)` — the candles' open/high/low/close/volume as five arrays (TA-Lib wants one array per field) · `CandleColumns::last()` — index of the last candle, the `endIdx` TA-Lib wants
  - `prepareHlcTalib(candles, ownLookback, cache, run)` — shared skeleton of every leaf that reads the candles' columns (open/high/low/close/volume; single- or multi-output): `run(columns, outBegIdx, outNbElement, out)` calls the TA-Lib function, the output is re-placed at outBegIdx; the lookback is `ownLookback` alone (no source). Counterpart of `prepareSourcedTalib`
  - `prepareTalibHlcNode(candles, period, TA_fn, TA_fn_Lookback, cache)` — runs a single-period high/low/close TA-Lib function through `prepareHlcTalib`; lookback = TA_xxx_Lookback(period)
- talib/talib_cached_node.cpp ✅
  - `TalibCachedNode` — base of every TA-Lib indicator computed once by `prepare` and then only indexed: owns the protected `cache_` (one slot per candle, NaN in warm-up) · `TalibCachedNode::eval` — reads the cache at bar i · `prepare` stays pure virtual
- talib/talib_sourced_node.cpp ✅
  - `TalibSourcedNode(name, source)` — TalibCachedNode with a `source` (TalibPeriodNode, MacdNode, BbandsNode, StochRsiNode): owns `source_`, throws "<name>: source cannot be null"; cache and eval come from the base
- talib/talib_period_node.cpp ✅
  - `TalibPeriodNode(name, source, period, minPeriod, TA_fn, TA_fn_Lookback)` — TalibSourcedNode for single-series TA-Lib nodes; period checked by validateTalibPeriod
  - `TalibPeriodNode::prepare` → prepareTalibPeriodNode
- talib/talib_hlc_node.cpp ✅
  - `TalibHlcNode(name, period, minPeriod, TA_fn, TA_fn_Lookback)` — TalibCachedNode base of high/low/close TA-Lib leaves (ATR, NATR, ADX, ADXR, CCI, WILLR, DX); period checked by validateTalibPeriod
  - `TalibHlcNode::prepare` → prepareTalibHlcNode (eval comes from TalibCachedNode)
- atr/atr_node.hpp ✅ — `AtrNode(period)` (TA_ATR Wilder, ≥ 1, lookback = period; in price units)
- {natr,adx,adxr,cci,willr,dx}/*_node.hpp ✅ — same shape as AtrNode, subclasses of TalibHlcNode (no source)
- trange/trange_node.cpp ✅ — `TrangeNode()` — TA_TRANGE, a LEAF over high/low/close (price units); lookback 1
- {avgprice,medprice,typprice,wclprice}/*_node.cpp ✅ — `AvgpriceNode` (o+h+l+c)/4 · `MedpriceNode` (h+l)/2 · `TyppriceNode` (h+l+c)/3 · `WclpriceNode` (h+l+2c)/4 — parameterless LEAVES (TalibCachedNode through `prepareHlcTalib`), lookback 0, price units
- obv/obv_node.cpp ✅ — `ObvNode()` — TA_OBV, a LEAF over close (hard-coded, no `source`) and volume; lookback 0; volume units
- ad/ad_node.cpp ✅ — `AdNode()` — TA_AD, a LEAF over high/low/close/volume; a flat bar adds nothing; lookback 0; volume units
- adosc/adosc_node.cpp ✅ — `AdoscNode(fast, slow)` — TA_ADOSC, a LEAF over high/low/close/volume; throws on a period outside [2, 100000] or **fast >= slow** (TA-Lib would invert the roles silently); lookback = slow - 1
- mfi/mfi_node.cpp ✅ — `MfiNode(period)` — TA_MFI (0..100), a LEAF over high/low/close/volume; throws on a period outside [2, 100000]; lookback = period
- ultosc/ultosc_node.cpp ✅ — `UltoscNode(p1, p2, p3)` — TA_ULTOSC (0..100), a LEAF over high/low/close; throws on a period outside [1, 100000] or **not p1 < p2 < p3** (TA-Lib would sort them silently); lookback = p3
- sar/sar_node.cpp ✅ — `SarNode(acceleration, maximum)` — TA_SAR, a LEAF over high/low (price units); throws unless both are finite in ]0, kMaxUnitStep = 1] (`validateTalibPositive`) and **acceleration <= maximum** (TA-Lib would lower the acceleration silently); lookback 1
- macd/macd_node.cpp ✅ — `enum MacdOutput {Macd, Signal, Hist}` · `MacdNode(source, fast, slow, signal, output)` — TA_MACD, keeps the selected series; throws on null source, periods outside TA-Lib's range, or fast >= slow (TA-Lib would swap them silently); lookback = source + (slow-1) + (signal-1)
  - `MacdNode::prepare` → prepareSourcedTalib (a TalibSourcedNode: source, cache and eval come from the base)
- bbands/bbands_node.cpp ✅ — `enum BbandsOutput {Upper, Middle, Lower}` · `BbandsNode(source, period, devUp, devDown, output)` — TA_BBANDS (SMA, population stddev), keeps the selected band; throws on null source, period < 2, widths via validateTalibWidth; lookback = source + period - 1
  - `BbandsNode::prepare` → prepareSourcedTalib (a TalibSourcedNode)
- stoch/stoch_output.hpp ✅ — `enum StochOutput {K, D}`, shared by StochNode and StochRsiNode (neither depends on the other)
- stoch/stoch_node.cpp ✅ — `StochNode(fastK, slowK, slowD, output)` — TA_STOCH (SMA/SMA), a LEAF over high/low/close, keeps %K or %D; throws on a period outside [1, 100000]; lookback = (fastK-1) + (slowK-1) + (slowD-1), the same for both outputs
  - `StochNode::prepare` → prepareHlcTalib (a TalibCachedNode: cache and eval come from the base)
- aroon/aroon_node.cpp ✅ — `enum AroonOutput {Up, Down, Osc}` · `AroonNode(period, output)` — TA_AROON (fills (down, up) in that order), a LEAF over high/low; osc = up − down (= TA_AROONOSC); throws on a period < 2; lookback = period
  - `AroonNode::prepare` → prepareHlcTalib (a TalibCachedNode)
- stochrsi/stochrsi_node.cpp ✅ — `StochRsiNode(source, period, fastK, fastD, output)` — TA_STOCHRSI (fastD by SMA), keeps %K or %D (`StochOutput`); reads ONE series (the RSI of `source`), no high/low; throws on null source, period < 2, fastK/fastD outside [1, 100000]; lookback = source + period + (fastK-1) + (fastD-1)
  - `StochRsiNode::prepare` → prepareSourcedTalib (a TalibSourcedNode)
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
    - `parseValue(node, path)` — const, field, add/sub/mul/div, sma/ema/rsi/wma/dema/tema/trima/kama/linearreg/stddev/max/min/sum/roc/rocp/mom/cmo/trix (source default close), the three tables `periodNodes` (source + period), `multiOutputNodes` and `leafNodes` (no source, they read the candles directly): atr/natr/adx/adxr/cci/willr/dx/mfi (`hlcNode<Node>`, period required), macd/bbands/stoch/stochrsi/aroon (`multiOutputNodes`: `macdNode` defaults 12/26/9, `bbandsNode` period required, widths default 2, `stochNode` defaults 14/3/3 (no source), `stochRsiNode` source + defaults 14/5/3, both reading `output` through `stochOutputOf`, `aroonNode` period required (no source), `output` required); trange/obv/ad/avgprice/medprice/typprice/wclprice (`leafNode<Node>`, no parameter), adosc (`adoscNode` defaults 3/10), sar (`sarNode` defaults 0.02/0.2, read by `unitStepOf`), ultosc (`ultoscNode` defaults 7/14/28), all in `leafNodes`; every schema type is built (no "not implemented yet" left)
    - `periodOf` (integer in [1, 5000]) · `optionalPeriodOf` (same, absent → default) · `boundedNumberOf(node, key, path, default, upper)` (finite number in ]0, upper], absent → default; the error names the bound) · `positiveNumberOf` (= boundedNumberOf with kMaxPositiveNumber; bbands) · `unitStepOf` (= boundedNumberOf with kMaxUnitStep; sar) · `enumOf<E>(node, key, path, choices)` (a string member → enum, error lists the choices in schema order; used by `fieldOf` and the "output" of macd/bbands/stoch/stochrsi/aroon) · `stochOutputOf(node, path)` (the "k" | "d" output of stoch and stochrsi, one `enumOf` table) · `sourceOf` · `fieldOf` · `typeOf` · `member` · `withPath` (re-throws node ctor errors with the path)
    - `checkedTypeOf` + `requireOnlyKeys` — unknown key → error (schema additionalProperties false) · `DepthGuard` — nesting > 64 → error · `periodNode<Node>` — builder of every single-series, single-period indicator
- rule_strategy.cpp ✅
  - `RuleStrategy(long, short, candles)` — prepares both rules once, lookback = max; throws on null long rule or lookback ≥ candles.size()
  - `RuleStrategy::next(candles, i)` — warm-up → Flat · long&short → Flat · long → Long · short → Short; throws `logic_error` on other candles

## src/main.cpp
- `main(argc, argv)` — demo CLI through the C ABI ✅
  - `sideName(side)` — 1 → LONG, 2 → SHORT ✅
