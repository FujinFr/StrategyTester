# StrategyTester — Ce qu'il faut coder

Stack : TSX, Java, C++

---

## Ordre de dev

1. **Moteur C++ seul** → `make run-engine` doit afficher des métriques cohérentes.
2. **Pont FFM** avec un `run_backtest` qui renvoie une valeur bidon → `curl` l'endpoint, ça répond.
3. **Vraie logique** dans le moteur.
4. **Front** en dernier.

---

## ⚠️ Le contrat partagé (C++ ET Java doivent matcher à l'identique)

C'est ici que naissent 90 % des bugs d'interop. À figer une fois.

**Signature C ABI** (`engine_api.h`, sous `extern "C"`) :
```c
int run_backtest(const double* candles, int n, int strategy_id,
                 const double* params, int n_params,
                 double* out_equity, double* out_trades, int max_trades,
                 int* out_n_trades, double* out_metrics);
```

**Layouts à plat (tableaux de `double`) :**
| Buffer        | Taille          | Contenu (par élément)                                      |
|---------------|-----------------|-----------------------------------------------------------|
| `candles`     | 6 × n           | `[time, open, high, low, close, volume]`                  |
| `out_equity`  | n               | valeur du portefeuille à chaque barre                     |
| `out_trades`  | 6 × max_trades  | `[side, entryTime, entryPrice, exitTime, exitPrice, returnPct]` |
| `out_metrics` | ≥ 8             | voir ordre ci-dessous                                     |

**Ordre des métriques** (à ne jamais changer) :
`[0]totalReturn% · [1]cagr% · [2]sharpe · [3]maxDD% · [4]winRate% · [5]profitFactor · [6]numTrades · [7]réservé`

**Params** : `params[0]=fast`, `params[1]=slow`, `params[2]=feeBps`.

Retour : `0` = OK, `≠0` = erreur.

---

## C++ — `engine/`

- FAIT **`include/engine_api.h`** — la signature ci-dessus, sous `extern "C"`. Documente les layouts en commentaire.

- FAIT **`src/types.hpp`** — `namespace st`. Structs internes : `Candle`, `enum class Signal{Flat,Long}`, `Trade`, `Metrics`,
        `Result{vector<double> equity; vector<Trade> trades; Metrics metrics;}`.

- FAIT **`src/indicators.{hpp,cpp}`** — `double sma(const vector<double>& close, int i, int period)`. Moyenne les `period` dernières clôtures jusqu'à `i`.
    Renvoie `-1` si historique insuffisant (`i+1 < period`).

- FAIT **`src/strategies/strategy.hpp`** — classe abstraite. Virtuelle pure : `Signal next(const vector<ptr<srategy>> candles, int i) const`.
    **Règle anti-look-ahead : `next` ne lit JAMAIS au-delà de `i`.**

- FAIT **`src/strategies/sma_crossover.{hpp,cpp}`** — `SmaCrossover : Strategy`, construite `(fast, slow)`. `next` → `Long` si `sma(fast) > sma(slow)`,
  `Short` si `sma(fast) < sma(slow)`, `Flat` pendant la chauffe (`i < slow-1`) ou en cas d'égalité. Sommes glissantes (`fastSum`/`slowSum`) seedées une fois.

- FAIT **`src/backtest.{hpp,cpp}`** — `Result run(candles, strat, initialCapital, feeBps)`. Tout-ou-rien, suis `cash` + `units` :
  - equity courante : `E = cash + units*price`
  - position cible selon le signal : Long → `target = E/price` ; Short → `target = -E/price` ; Flat → `target = 0`
  - transaction unique (entrée, sortie, flip) : `Δ = target - units` ; `cash -= Δ*price + fee*|Δ*price|` ; `units = target`
  - **frais à l'entrée ET à la sortie** (`fee = feeBps/10000`), toujours soustrait sur `|Δ*price|`
  - enregistre le `Trade` à chaque fermeture (`side` = signe de `units` avant fermeture : Long=1, Short=2)
  - `equity[i] = cash + units*price`

- FAIT **`src/metrics.{hpp,cpp}`** — `Metrics computeMetrics(result, candles, initial)` :
  - rendement total ; CAGR via durée réelle (secondes → années)
  - **Sharpe annualisé** : `mean/std × √252` sur les rendements barre-à-barre de l'equity
  - max drawdown (suivi du pic courant) ; win rate ; profit factor
  - protège le `std` contre une variance négative (flottant)

- FAIT **`src/api.cpp`** — implémente `run_backtest` : reconstruis `vector<Candle>` depuis `candles` à plat, lis les params (défauts si `n_params` plus petit),
    choisis la stratégie via `switch(strategy_id)`, appelle `run` + `computeMetrics`, **recopie** equity/trades/metrics dans les buffers (respecte les strides), borne par `max_trades`.

- FAIT **`src/main.cpp`** — `main()` de test natif : génère une marche aléatoire **déterministe** (LCG seedé) ~1000 bougies, appelle `run_backtest`, `printf` les métriques.
    Ton banc d'essai sans Java.

- FAIT **`CMakeLists.txt`** — déjà écrit. (Rappel : quand on ajoute une stratégie, on ajoute son `.cpp` ici  dans le `switch` de `api.cpp`.)

**✅ Checkpoint :** `cd engine && cmake -B build && cmake --build build && ./build/engine_cli`

---

## Java — `backend/`

- [ ] **`api/dto/` (5 records)** — miroirs du JSON :
  - `BacktestRequest(String symbol, from, to, int fastPeriod, slowPeriod, double feeBps, initialCapital)`
  - `EquityPoint(long time, double equity)`
  - `TradeDto(String side, long entryTime, double entryPrice, long exitTime, double exitPrice, double returnPct)`
  - `MetricsDto(double totalReturnPct, cagr, sharpe, maxDrawdownPct, winRate, profitFactor, int numTrades)`
  - `BacktestResponse(List<EquityPoint> equityCurve, List<TradeDto> trades, MetricsDto metrics)`

- [ ] **`engine/NativeEngine.java`** — le pont FFM (le morceau délicat). Au constructeur :
  - `Linker.nativeLinker()` + `SymbolLookup.libraryLookup(libPath, Arena.global())`
  - `FunctionDescriptor.of(...)` dans l'ordre EXACT du header :
        retour `JAVA_INT`, puis `ADDRESS, JAVA_INT, JAVA_INT, ADDRESS, JAVA_INT, ADDRESS, ADDRESS, JAVA_INT, ADDRESS, ADDRESS`
  - `linker.downcallHandle(lookup.find("run_backtest").orElseThrow(), desc)`
  - Méthode `run(...)` : dans `try (Arena arena = Arena.ofConfined())`, `allocateFrom` pour les entrées, `allocate` pour les sorties, **UN SEUL** `handle.invoke(...)`,
        relis avec `toArray(JAVA_DOUBLE)` / `get(JAVA_INT,0)`.
  - **Règle d'or : une seule traversée, jamais par bougie.**

- [ ] **`engine/EngineBridge.java`** — conversion : `List<double[]>` → `double[n*6]` (`System.arraycopy`) → `NativeEngine.run` → reconstruis `BacktestResponse`
    (zippe equity + timestamps, déroule trades par paquets de 6, mappe metrics).

- [ ] **`engine/EngineConfig.java`** — `@Configuration`, 2 `@Bean` : `NativeEngine` (`@Value("${engine.lib-path}")`) et `EngineBridge`.

- [ ] **`data/MarketDataService.java`** — `@Service`, `List<double[]> fetch(symbol, from, to)`. Pour démarrer : même marche aléatoire déterministe que `main.cpp`.
    (Vrai fetch Stooq plus tard, ici.)

- [ ] **`api/BacktestController.java`** — `@RestController`, `@PostMapping("/api/backtest")` : `fetch` → `params = {fast, slow, feeBps}` → `engineBridge.run(candles, 0, params)`.

- [ ] **`resources/application.yml`** :
  ```yaml
  server:
    port: 8080
  engine:
    lib-path: ${ENGINE_LIB:../engine/build/libstrategytester.dylib}
  ```

- [ ] **`build.gradle`** (généré, à éditer) — ajoute à la fin :
  ```groovy
  tasks.register('buildEngine', Exec) {
      workingDir = file('../engine')
      commandLine 'sh', '-c', 'cmake -B build && cmake --build build'
  }
  tasks.named('bootRun') {
      dependsOn 'buildEngine'
      jvmArgs = ['--enable-native-access=ALL-UNNAMED']
  }
  ```

**✅ Checkpoint :** `run_backtest` renvoie une valeur bidon → `./gradlew bootRun` → `curl` l'endpoint répond.

---

## React — `frontend/`

- [ ] **`vite.config.ts`** — plugin React + proxy (interconnexion réseau, évite le CORS) :
  ```ts
  server: { proxy: { '/api': 'http://localhost:8080' } }
  ```
- [ ] **`src/types.ts`** — interfaces miroir des DTO Java (mêmes champs) : `EquityPoint`, `Trade`, `Metrics`, `BacktestResponse`, `BacktestRequest`.
- [ ] **`src/api/client.ts`** — `runBacktest(req): Promise<BacktestResponse>` : `fetch('/api/backtest', POST, JSON)`, throw si `!res.ok`.
- [ ] **`src/ui/StrategyForm.tsx`** — champs (symbole, SMA fast/slow, frais, capital) en `useState` + bouton `onRun`. Props `{ onRun, loading }`.
- [ ] **`src/ui/EquityChart.tsx`** — `lightweight-charts` v4 dans `useEffect([data])` : `createChart` → `addLineSeries` → `setData(data.map(p => ({ time: p.time as UTCTimestamp, value: p.equity })))` → `fitContent()`. **Nettoie avec `chart.remove()` au retour.**
- [ ] **`src/ui/MetricsPanel.tsx`** — les 7 métriques en cartes. Props `{ m: Metrics }`.
- [ ] **`src/ui/TradesTable.tsx`** — tableau des trades (dates `new Date(t*1000)`, `returnPct` colorée selon le signe). Props `{ trades: Trade[] }`.
- [ ] **`src/App.tsx`** — état (`result`, `loading`, `error`), `handleRun` (try/catch autour de `runBacktest`), compose le form + (si résultat) panel + chart + table.

---

## Racine

- [ ] **`Makefile`** — cibles `.PHONY` :
  - `engine` : `cd engine && cmake -B build && cmake --build build`
  - `run-engine` : `./engine/build/engine_cli`
  - `run-backend` : `cd backend && ./gradlew bootRun`
  - `run-frontend` : `cd frontend && npm run dev`
  - `build`, `clean`

---

## Lancer l'app finale (2 terminaux)

```
make run-backend     # :8080  (recompile le C++ via Gradle)
make run-frontend    # :5173
```
