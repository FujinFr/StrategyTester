# StrategyTester

Deux services dans la même application, pour les cryptos :

- **Backtester** : rejouer une stratégie sur l'historique d'Hyperliquid et obtenir un rapport chiffré. La stratégie vient d'un formulaire, d'une phrase traduite par une IA locale, ou d'un JSON.
- **Memecoins** : analyser en lecture seule les tokens qui sortent sur Pump.fun. Aucune transaction n'est signée ni envoyée.

Un backtest mesure un avantage sur le passé, pas une garantie pour la suite.

```
                    front React (:5173)
        /backtest          /account        /memecoin
            │                  │                │
   backend NestJS      accounts NestJS    memecoin/api NestJS
      (:8080)             (:3002)            (:3001)
   koffi │  └ Ollama,        │                  │
         │    Hyperliquid    └──── MongoDB ─────┤
   engine (C++)                        memecoin/worker (Rust)
```

Ce que fait chaque écran : [`STATUS.md`](STATUS.md). Ce qui reste : [`StrategyTester/TODO.md`](StrategyTester/TODO.md).

## Lancer en local

Il faut Node ≥ 22.22, Bun 1.4, CMake ≥ 3.20, [vcpkg](https://github.com/microsoft/vcpkg) dans `~/vcpkg` (ou `VCPKG_ROOT`), et un MongoDB. Rust seulement pour le worker memecoin.

```sh
cd StrategyTester
for d in backend accounts frontend; do (cd $d && bun install --frozen-lockfile --ignore-scripts); done
cp backend/.env.example backend/.env       # remplir OLLAMA_MODEL, même sans Ollama
cp accounts/.env.example accounts/.env     # remplir AUTH_SECRET (openssl rand -base64 32)
```

Puis un terminal par service :

```sh
make run-accounts     # :3002, à lancer en premier : sans lui, les autres API répondent 503
make run-backend      # :8080, compile aussi le moteur C++
make run-frontend     # :5173
```

Tous les écrans, sauf l'accueil, demandent un compte. Sous Linux, mettre `.so` à la place de `.dylib` dans `backend/.env` si le backend est lancé sans `make`.

- **Décrire une stratégie en mots** demande [Ollama](https://ollama.com) avec le modèle nommé par `OLLAMA_MODEL`. Sans Ollama, la règle s'écrit en JSON ; le backend refuse quand même de démarrer si la variable est vide, n'importe quel nom convient alors.
- **Memecoins** : [`memecoin/README.md`](StrategyTester/memecoin/README.md).
- **Docker** : pas encore utilisable. `docker compose` ne donne pas au backend ses variables obligatoires, et le front n'a pas de route vers les API ; reste à faire dans `StrategyTester/TODO.md`.

## Tester

| Commande (depuis `StrategyTester/`) | Ce qu'elle vérifie |
|---|---|
| `make test-engine` | moteur C++ |
| `make test-rules test-guards test-equivalence test-indicators test-catalogue test-parser` | règles JSON, nœud par nœud |
| `make test-backend` | pont avec le moteur et routes HTTP |
| `make test-accounts` | comptes (Docker requis) |
| `cd frontend && bun run lint && bun run test && bun run build` | front |
| `cd memecoin && cargo test` · `cd memecoin/api && bun run test` | memecoins (Docker requis pour l'API) |

`bun run test`, jamais `bun test` : ce dernier lance un autre outil.

## Où est quoi

| Dossier de `StrategyTester/` | Contenu |
|---|---|
| `engine/` | moteur C++ ; contrat avec le backend dans `include/engine_api.h` |
| `schema/` | format JSON d'une règle, avec 10 exemples ([`README`](StrategyTester/schema/README.md)) |
| `backend/` | API du backtester |
| `accounts/` | comptes et contacts X |
| `memecoin/` | règles et worker en Rust, API |
| `frontend/` | toutes les pages ; composants communs dans Storybook (`bun run storybook`) |
