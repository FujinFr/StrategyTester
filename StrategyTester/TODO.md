# StrategyTester — Ce qu'il faut coder

Stack : C++ (moteur) · Java/Spring (API + pont FFM) · React/TSX (UI)

---

## Ordre de dev global

1. ✅ **Moteur C++ seul** — `make run-engine` affiche des métriques cohérentes.
2. 🚧 **Pont FFM** — Java appelle `run_backtest` sur des bougies synthétiques → mêmes chiffres que `test_api`.
3. ⬜ **Données réelles + REST** — CSV Nasdaq daily, endpoint `POST /api/backtest`, `curl` répond.
4. ⬜ **Front React** — formulaire + equity curve + tableau de trades + métriques.
5. ⬜ **Voie B (AST + IA locale)** — seulement quand 1→4 tournent de bout en bout.

---

## ⚠️ Le contrat partagé (C++ ET Java doivent matcher à l'identique)

C'est ici que naissent 90 % des bugs d'interop. **Source de vérité : `engine/include/engine_api.h`.**

**Signature C ABI — 12 paramètres** (l'ordre est sacré) :
```c
int run_backtest(const double* candles, int n, int strategy_id,
                 const double* params, int n_params,
                 double* out_equity, double* out_trades, int max_trades,
                 int* out_n_trades, double* out_metrics,
                 double initialCapital, double fee);
```

**Layouts à plat (tableaux de `double`) :**
| Buffer        | Taille          | Contenu (par élément)                                           |
|---------------|-----------------|-----------------------------------------------------------------|
| `candles`     | 6 × n           | `[time, open, high, low, close, volume]`                        |
| `params`      | n_params        | `params[0]=fast`, `params[1]=slow` (pour SmaCrossover)          |
| `out_equity`  | n               | valeur du portefeuille à chaque barre                           |
| `out_trades`  | 6 × max_trades  | `[side, entryTime, entryPrice, exitTime, exitPrice, returnPct]` |
| `out_metrics` | ≥ 8             | voir ordre ci-dessous                                           |

- `side` : 1.0 = Long, 2.0 = Short.
- `fee` : en **basis points** (10.0 = 0,10 %), appliqués à l'entrée ET à la sortie.
- Retour : `0` = OK, `≠0` = erreur.

**Ordre des métriques** (à ne jamais changer) :
`[0]totalReturn% · [1]cagr% · [2]sharpe · [3]maxDD% · [4]winRate% · [5]profitFactor · [6]numTrades · [7]réservé`

---

## C++ — `engine/` — ✅ FAIT

`engine_api.h` · `types.hpp` · `indicators.{hpp,cpp}` · `strategies/strategy.hpp` ·
`strategies/sma_crossover.{hpp,cpp}` · `backtest.{hpp,cpp}` · `metrics.cpp` · `api.cpp` ·
harnais `tests/` (sma_crossover, run, api) · CLI `src/main.cpp`.

Vérification : `make run-engine` et `make test-engine`.

---

## Java — `backend/` — 🚧 EN COURS (ordre EXACT des fichiers)

Package : `com.baptiste.backtester`. Les squelettes vides existent déjà.
Échafaudage déjà posé : `build.gradle` (tâche `buildEngine`, `--enable-native-access`,
system property `engine.lib-path`) · `application.yml`.

### 1. `api/dto/` — les 5 records miroirs (échauffement, ~15 min)
Miroirs des structs C++ (règle « types miroirs » du CLAUDE.md). Dans l'ordre :
1. `TradeDto.java` — record : side, entryTime, entryPrice, exitTime, exitPrice, returnPct.
2. `MetricsDto.java` — record : les 7 métriques (le champ réservé ne traverse pas).
3. `EquityPoint.java` — record : time, equity.
4. `BacktestRequest.java` — record : ce que le front enverra (strategyId, params,
   initialCapital, feeBps, bornes de dates).
5. `BacktestResponse.java` — record : metrics + equity + trades.

### 2. `engine/NativeEngine.java` — le downcall (CŒUR, le morceau délicat)
Responsabilité unique : charger la dylib et exposer le `MethodHandle` de `run_backtest`.
Ne connaît QUE le C ABI — aucun DTO ici.
- `SymbolLookup` sur le chemin de la dylib → trouve le symbole `run_backtest`.
- `FunctionDescriptor` : traduire les 12 paramètres UN PAR UN, dans l'ordre.
  Questions à te poser : `const double*` → quel `ValueLayout` ? `int` → lequel ?
  Et le `int*` de `out_n_trades` — pointeur ou entier ?
- `Linker.nativeLinker().downcallHandle(...)` → `MethodHandle`, construit UNE fois.
- Doc : https://openjdk.org/jeps/454 ·
  https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/foreign/package-summary.html

### 3. `engine/EngineBridge.java` — le marshalling (CŒUR)
Responsabilité unique : DTOs ↔ segments off-heap, UN SEUL downcall (règle d'or).
- `Arena.ofConfined()` en try-with-resources.
- Allouer : candles 6×n, params, out_equity n, out_trades 6×max_trades,
  out_n_trades (1 int), out_metrics 8.
- Remplir candles (à plat, même ordre que le C++), invoquer, vérifier rc == 0,
  **relire les sorties AVANT la fin du try** (l'Arena meurt à la sortie),
  reconstruire les DTOs.
- Piège : ne lire que `out_n_trades` trades dans out_trades, pas max_trades.
- Doc : https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/foreign/Arena.html ·
  https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/foreign/MemorySegment.html

### 4. `NativeEngineTest.java` (test JUnit — échafaudage) → **CHECKPOINT FFM**
Régénère les MÊMES 400 bougies synthétiques que `tests/test_api.cpp`
(même formule sinusoïdale, SMA 10/30, capital 10000, fee 10 bps) et vérifie que
les métriques Java == métriques C++ (totalReturn ≈ 40.13 %, 11 trades…).
Si ça matche : la frontière est prouvée. `cd backend && ./gradlew test`.

### 5. `engine/EngineConfig.java` — wiring Spring
`@Configuration` : lit `engine.lib-path` (application.yml / system property),
expose NativeEngine + EngineBridge en beans.
Doc : https://docs.spring.io/spring-boot/reference/features/external-config.html

### 6. Données : récupérer le CSV Nasdaq daily (pas du code)
`backend/src/main/resources/data/nasdaq_daily.csv`. Source à choisir
(ex. stooq.com symbole `^ndx`, export Yahoo Finance). Format attendu :
date, open, high, low, close, volume.

### 7. `data/MarketDataService.java` — chargement des données (CŒUR)
Lit le CSV → liste de bougies triées par date croissante, filtrées sur la
période demandée. C'est LUI qui garantit l'ordre chronologique.

### 8. `api/BacktestController.java` — le REST (CŒUR)
`POST /api/backtest` : BacktestRequest → MarketDataService → EngineBridge →
BacktestResponse. CORS pour le front Vite (:5173).
Doc : https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-controller.html ·
https://docs.spring.io/spring-framework/reference/web/webmvc-cors.html

### 9. **CHECKPOINT REST** — le backend répond
`make run-backend` puis :
```
curl -s -X POST localhost:8080/api/backtest -H 'Content-Type: application/json' \
  -d '{"strategyId":0,"params":[10,30],"initialCapital":10000,"feeBps":10}'
```

---

## React — `frontend/` — ⬜ (ordre des fichiers)

1. `src/types.ts` — interfaces TS miroirs des DTOs Java (3e couche de la règle miroirs).
2. `src/api.ts` — un `fetch` typé vers `POST /api/backtest`.
3. Formulaire de config (stratégie, fast/slow, capital, fees, période).
4. Affichage métriques (cartes chiffrées).
5. Equity curve (graphe) + tableau des trades.
   Lib de graphe au choix : https://recharts.org/ (simple, React-natif) ou
   https://tradingview.github.io/lightweight-charts/ (finance, plus pro).

---

## Voie B (AST + IA locale) — ⬜ PLUS TARD

Ne pas commencer avant que 1→4 du plan global tournent. Décisions actées (CLAUDE.md § Voie B) :
l'utilisateur décrit sa stratégie en texte ; **Java orchestre** (appelle Ollama, valide le JSON,
boucle de réparation) ; **C++ construit et évalue l'AST**. Rien de l'existant n'est à refaire —
on AJOUTE :

1. **JSON Schema des règles** (papier-crayon, ~2-4 h) — LE livrable de conception.
   Un seul document, trois consommateurs : prompt IA, validateur Java, parseur C++.
2. **C++** : nœuds AST (Valeur/Condition/Logique), parseur nlohmann/json → AST,
   `RuleStrategy : Strategy` (le backtest ne change pas). (~8-13 h)
3. **Contrat v2 FFM** : la string JSON traverse (nouvelle signature C ABI + DTO Java + TS). (~3-5 h)
4. **Chaîne IA** : Java ⇄ Ollama + boucle de réparation ; endpoints séparés
   `/api/strategy/parse` (texte → règle validée, confirmée par l'utilisateur dans le front)
   et `/api/backtest` (règle → résultats). (~7-12 h)

Doc : nlohmann/json https://json.nlohmann.me/ · JSON Schema https://json-schema.org/learn ·
API Ollama https://docs.ollama.com/api (format `/api/chat`, option `format: json`).

---

## Build / run

```
make run-engine     # moteur C++ seul (CLI démo via C-ABI)
make test-engine    # les 3 harnais de test C++
make run-backend    # API :8080 (Gradle recompile la dylib avant)
make run-frontend   # Vite :5173
```
