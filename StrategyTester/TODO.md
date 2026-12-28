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
5. ✅ **Source de données crypto** — Hyperliquid (`candleSnapshot`).
6. ✅ **Voie B (AST + IA locale)** — phrase → JSON → AST. ⬜ Reste un essai avec un vrai Ollama (`make smoke-ollama`).
7. ✅ **Module memecoin** — code écrit ; ⬜ jamais essayé avec une vraie clé Helius. Voir `memecoin/README.md`.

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
`overrides` (package.json) : `multer` et `js-yaml` forcés en versions corrigées (Nest 11 épingle des versions vulnérables).

---

## Memecoin — `memecoin/` — ✅ code, ⬜ essai réel

Lancer, configurer, ce qui marche : `memecoin/README.md`. Limites et prix des services : `memecoin/docs/fournisseurs.md`.

- ⬜ Premier lancement avec une clé Helius (courbes, trades, webhook), puis relever les crédits consommés dans les logs.
- ⬜ Remplir `memecoin/config/known-x-accounts.txt` (comptes X de confiance).
- ⬜ Docker : images du worker et de l'API, services dans `docker-compose.yml`.
- ⬜ Décider comment reconnaître un utilisateur, pour vérifier un tweet depuis le navigateur.

❓ **Dockerfile Rust : `cargo build-bpf` au lieu d'un `cargo build` classique ?** À vérifier.
`build-bpf` (déprécié → `cargo build-sbf`) compile un **programme on-chain** Solana (cible
SBF, déployé sur la chaîne) — pas un binaire qui tourne dans un conteneur. Tant que le
worker reste un client off-chain en lecture seule, `cargo build --release` suffit.

⚠️ PumpPortal : `subscribeTokenTrade` est **payant** (0,01 SOL / 10 000 messages), contrairement à la spec.

---

## Voie B (AST + IA locale) — ✅ code

Voir CLAUDE.md § Reprise. Le rôle « douanier + orchestrateur » (appel Ollama, validation du JSON,
boucle de réparation) passe de Java à **NestJS** : un module `strategy/` (controller `/api/strategy/parse`, service Ollama, validation JSON Schema).

1. ✅ JSON Schema des règles (`schema/`).
2. ✅ C++ : nœuds, `rule_strategy`, test d'équivalence, parseur.
3. ✅ Contrat v2 : la règle JSON traverse koffi, `POST /api/backtest/rule`.
4. ✅ Chaîne IA : `POST /api/strategy/parse` (Ollama + boucle de réparation). ⬜ À essayer avec un vrai modèle.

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
make run-frontend   # Vite :5173 (+ Storybook : cd frontend && bun run storybook)
docker compose up --build
```

CI : `engine` · `backend` · `frontend` · `memecoin` (Rust fmt/clippy/test + API) · `publish`
(images GHCR, gardée par les tests moteur + backend).
