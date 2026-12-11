# StrategyTester — Ce qu'il faut coder

Deux services dans la même appli, **crypto uniquement** :

```
                  React (frontend/ :5173)
          /backtest/*                 /memecoin/*
               │                           │
   backend/ (NestJS :8080)        memecoin/api (NestJS :3001)
               │ koffi                     │ Mongoose
   engine/ (C++ lib .so/.dylib)   MongoDB ◄── memecoin/ worker (Rust)
```

- **Backtester** : C++ (moteur) · Node/TS — **NestJS 11** (API + pont **koffi**) · React.
- **Memecoin** : Rust (core pur + worker d'ingestion) · Node/TS (API) · React.
  Spec : `roadMapEtIdees/PROJET-solana-memecoin-intelligence.md`.

---

## Ordre de dev global

1. ✅ **Moteur C++ seul** — `make run-engine` affiche des métriques cohérentes.
2. ✅ **Pont natif** — d'abord Java FFM (09/07/2026), puis **porté en Node/koffi (30/10/2026)** :
   mêmes chiffres que `test_api` (40,13 %, 11 trades), verrouillé par `backend/test/engine/engine.service.spec.ts`.
3. ✅ **REST** — `POST /api/backtest`, erreurs RFC 9457 avec `engineCode`.
4. ✅ **Front React** — formulaire + equity curve + tableau de trades + métriques.
5. ⬜ **Source de données crypto** — LA prochaine étape (voir ci-dessous) : sans elle,
   `/api/backtest` répond **503**.
6. ⬜ **Voie B (AST + IA locale)** — étape 2a (nœuds) faite, `rule_strategy` ensuite (CLAUDE.md).
7. ⬜ **Module memecoin** — sessions 1 → 9 de la spec.

---

## ⚠️ Le contrat partagé (C++ ET TS doivent matcher à l'identique)

C'est ici que naissent 90 % des bugs d'interop. **Source de vérité : `engine/include/engine_api.h`.**
Miroirs : `backend/src/engine/interfaces/engine.interface.ts` (codes, layouts) · `providers/native-engine.provider.ts` (signature).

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
- Retour : `0` = OK, `1` = valeur utilisateur invalide (400), `2` stratégie inconnue,
  `3` métrique non finie, `4` erreur interne (500).

**Ordre des métriques** (à ne jamais changer) :
`[0]totalReturn% · [1]cagr% · [2]sharpe · [3]maxDD% · [4]winRate% · [5]profitFactor · [6]numTrades · [7]réservé`

---

## C++ — `engine/` — ✅ FAIT

`engine_api.h` · `types.hpp` · `indicators.{hpp,cpp}` · `strategies/` · `backtest.{hpp,cpp}` ·
`metrics.cpp` · `api.cpp` · `rules/` (nœuds AST, Voie B) · harnais `tests/` · CLI `src/main.cpp`.

- ✅ **Annualisation crypto (30/10/2026)** : Sharpe sur **365** périodes/an (marché 24/7),
  plus 252. Constante `periodsPerYear` dans `metrics.cpp`.
- ⬜ La faire **voyager en paramètre** avant d'accepter un timeframe ≠ daily
  (1h → 365 × 24, 15m → 365 × 96), sinon Sharpe faux en silence.

Vérification : `make run-engine` · `make test-engine` (67 vérifications) · `make test-rules` (115).

---

## Backend — `backend/` (NestJS) — ✅ PORTÉ DEPUIS JAVA

Même découpage que GetWelcom : un module Nest par domaine, chacun avec ses couches.

```
src/
├── main.ts · app.module.ts · config/ (env Zod, token ENV)
├── common/            filters/api-exception.filter.ts (≈ ApiExceptionHandler) · interfaces/
├── engine/            LE MOTEUR (pas de controller : interne)
│   ├── providers/native-engine.provider.ts   koffi → run_backtest      (≈ NativeEngine)
│   ├── engine.service.ts                     buffers + 1 appel natif   (≈ EngineBridge)
│   ├── utils/engine-output.utils.ts          buffers plats → objets    (traduction)
│   ├── interfaces/engine.interface.ts        codes, layouts, ESide, IBacktestResult
│   └── errors/engine.errors.ts               EngineError.forCode + 4 sous-classes
├── market-data/       LES DONNÉES
│   ├── repositories/market-data.repository.ts  la source (vide → 503)
│   ├── market-data.service.ts                  bougies du domaine / layout plat
│   ├── utils/candles.utils.ts                  ICandle[] → Float64Array  (traduction)
│   ├── market-data.controller.ts               GET /api/market-data/candles
│   └── dto/ · interfaces/ · errors/
└── backtest/          LE CALCUL : market-data → engine
    ├── backtest.controller.ts                  POST /api/backtest
    ├── backtest.service.ts
    └── dto/ (class-validator + Swagger) · interfaces/
test/  engine/ (équivalence Java) · market-data/ · backtest/ (e2e supertest) · utils/
```

Vérification : `make test-backend` (17 tests : 10 portés de `EngineBridgeTest`/`EngineErrorCodesTest`,
5 e2e HTTP, 2 sur la traduction des bougies) · `make run-backend` · Swagger sur `/api/docs`.

⚠️ **NestJS 11, pas 12** : Nest 12 est livré en ESM seul, et Jest le gère mal. Nest 11 est toujours
maintenu ; passer en 12 = passer le backend en ESM (+ Vitest). Dependabot bloque les majeures `@nestjs/*`.
`overrides` npm : `multer` et `js-yaml` forcés en versions corrigées (Nest 11 épingle des versions vulnérables).

### ⬜ 5. Source de données crypto — Hyperliquid (CŒUR)

Seul `market-data/repositories/market-data.repository.ts` change (il renvoie des `ICandle`, le service fait la traduction) :
- `POST https://api.hyperliquid.xyz/info`, body `{ "type": "candleSnapshot", "req": { coin, interval, startTime, endTime } }`
  (temps en **millisecondes**, le contrat C ABI est en **secondes**).
- Vérifier sur la doc officielle : le plafond de bougies par requête (pagination), le format
  des champs (`o/h/l/c/v` en **chaînes**), le tri chronologique.
- Le contrat change d'un champ : `BacktestRequest.coin` (+ `interval` plus tard) → DTO Zod,
  `frontend/src/features/backtest/types.ts`, et le formulaire.
- Les bougies doivent être des `ICandle` en **secondes**.
- Les bougies doivent arriver **triées** : le moteur renvoie le code 1 sinon.

Doc : https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint

### ⬜ Dette reprise du Java (inchangée volontairement)
- `max_trades = n / 2` dans `engine/engine.service.ts` : **tronque en silence** (n=400 → 199 trades perdus
  sur une stratégie qui change de sens à chaque barre). Dimensionner à `n - 1`, ou lever une erreur.
- `frontend/src/features/backtest/api/client.ts` appelle `http://localhost:8080` **en dur** :
  passer en URL relative (`/api/backtest`) — le proxy Vite est déjà en place, nginx à faire.

---

## Memecoin — `memecoin/` — ⬜ SESSION 1 EN COURS

Choix des bibliothèques (30/10/2026) — chercher une lib AVANT d'écrire :
- **Rust** : `mongodb` (driver officiel), `tokio-tungstenite`, `reqwest`, `helius`, `pump-rust-client`
  (oracle des maths de courbe), `backon` (pas `backoff` : RUSTSEC), `governor`, `config`,
  `tracing`, `ts-rs`, `strsim` + `unicode-security`.
- **API** : **NestJS 11** (comme le backend : controllers / services / repositories / dto / entities, Jest + supertest),
  Mongoose via `@nestjs/mongoose` (les entités `modules/tokens/entities` sont le schéma, index par `syncIndexes` ; le worker
  Rust les reflète en structs serde). MongoDB à la place de Postgres + Kysely + sqlx, et Nest à la place de Fastify
  (décisions du 11/12/2026 : Baptiste connaît Nest et Mongoose).
  Champs des entités en camelCase (`capturedAt`, `virtualSolReserves`, `isCurveComplete`…) : les structs serde du worker Rust
  devront porter `#[serde(rename_all = "camelCase")]` (et `_id` reste `_id`).
- **Front** : TanStack Query / Table **v9**, lightweight-charts, react-hook-form + Zod, Storybook.

Fichiers Rust : **créés au fur et à mesure**, pas de prototypes à l'avance.
Ordre conseillé pour apprendre : `error` (Result) → `curve` (overflow, u128) → filtres
(itérateurs, HashMap) → tweets (strings, lifetimes) → baseline (génériques) → worker (async/tokio).

❓ **Dockerfile Rust : `cargo build-bpf` au lieu d'un `cargo build` classique ?** À vérifier.
`build-bpf` (déprécié → `cargo build-sbf`) compile un **programme on-chain** Solana (cible
SBF, déployé sur la chaîne) — pas un binaire qui tourne dans un conteneur. Tant que le
worker reste un client off-chain en lecture seule, `cargo build --release` suffit.

⚠️ PumpPortal : `subscribeTokenTrade` est **payant** (0,01 SOL / 10 000 messages), contrairement à la spec.

---

## Voie B (AST + IA locale) — 🚧

Voir CLAUDE.md § Reprise. Le rôle « douanier + orchestrateur » (appel Ollama, validation du JSON,
boucle de réparation) passe de Java à **NestJS** : un module `strategy/` (controller `/api/strategy/parse`, service Ollama, validation JSON Schema).

1. ✅ JSON Schema des règles (`schema/`).
2. 🚧 C++ : nœuds faits (115 assertions) → `rule_strategy` → `SmaNode` → test d'équivalence →
   parseur nlohmann/json.
3. ⬜ Contrat v2 : la string JSON traverse koffi (nouvelle signature C ABI + DTO Zod + TS).
4. ⬜ Chaîne IA : Node ⇄ Ollama + boucle de réparation ; `/api/strategy/parse` puis `/api/backtest`.
   ⚠️ **Timestral** (Mistral, https://github.com/mistralai/timestral) n'est **pas** un candidat pour ce
   rôle : c'est un modèle de **prévision de séries temporelles** (OHLCV → quantiles de prévision), pas un
   LLM texte → JSON. Piste séparée : un futur nœud de prévision dans l'AST. Python/torch, poids sur HF
   (5M à 209M, licence MIT modifiée) → passerait par un service à part, pas par Ollama.

### 🔄 Revirement (04/11/2026) : un AGENT + un serveur MCP, au lieu d'un chatbot

On abandonne le modèle « chatbot » (le texte part vers le backend, NestJS appelle Ollama
et répare le JSON). À la place, un **agent** fait la traduction et pilote le backend
lui-même, via un **serveur MCP** qui expose nos fonctions comme outils.

```
 AVANT (chatbot)                            APRÈS (agent + MCP)
 React ─texte─► NestJS ─prompt─► Ollama     React (fenêtre agent, remplace le chat)
                  │  ◄──JSON──┘               │ message
                  │  boucle de réparation      ▼
                  ▼                          AGENT ── traduit texte → JSON de règle
               backtest                       │ appels d'outils MCP
                                              ▼
                                           serveur MCP ──► fonctions du backend
                                              (validate_rule, run_backtest, get_candles…)
                                              │
                                           NestJS : reste le DOUANIER (valide), jamais constructeur
```

- **On pourra parler à l'agent depuis le front**, à la place du chat prévu.
- **La traduction texte → JSON** passe de NestJS à l'agent. La **boucle de réparation**
  devient naturelle : l'outil `validate_rule` renvoie l'erreur précise, et l'agent corrige
  puis rappelle.
- **NestJS reste douanier** : chaque outil MCP revalide le JSON (schéma, indicateurs connus,
  périodes). L'agent peut halluciner, la validation ne change pas de place.
- Ce qui change dans le plan : l'étape 4 ci-dessus (« Node ⇄ Ollama + boucle de réparation »)
  et l'endpoint `/api/strategy/parse` sont **remplacés** par le serveur MCP et ses outils.
  Le schéma, le parseur C++ et le contrat v2 sont **inchangés**.
- ⬜ À trancher : quel agent/modèle (local via Ollama, ou autre) · où vit le serveur MCP (module
  Nest, ou process à part qui appelle l'API REST) · liste exacte des outils exposés · comment le
  front parle à l'agent (WebSocket/SSE, streaming des appels d'outils).

Doc : nlohmann/json https://json.nlohmann.me/ · JSON Schema https://json-schema.org/learn ·
API Ollama https://docs.ollama.com/api.

---

## Build / run

```
make run-engine     # moteur C++ seul (CLI démo via C-ABI)
make test-engine    # assertions + harnais C++
make test-rules     # nœuds d'AST (Voie B)
make run-backend    # API Node :8080 (recompile la lib C++ avant)
make test-backend   # pont koffi + e2e HTTP (Jest)
make run-frontend   # Vite :5173 (+ Storybook : cd frontend && npm run storybook)
docker compose up --build
```

CI : `engine` · `backend` · `frontend` · `memecoin` (Rust fmt/clippy/test + API) · `publish`
(images GHCR, gardée par les tests moteur + backend).
