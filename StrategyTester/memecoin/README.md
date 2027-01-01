# Memecoin — analyse des nouveaux tokens Pump.fun

Lecture seule : ni clé privée, ni signature, ni envoi de transaction. Un score résume des mesures, ce n'est pas un conseil d'achat.

```
 PumpPortal ─┐
 Helius ─────┼─► worker (Rust) ─► MongoDB ◄─► API (NestJS :3001) ◄─ front (:5173/memecoin)
 X, IPFS ────┘                                  ▲
                    Helius webhook ─────────────┘
```

| Dossier | Rôle |
|---|---|
| `crates/core` | règles pures : courbe, filtres, score, paper trading, vérification de tweets, achats |
| `crates/worker` | connexions, boucles, écritures en base |
| `api` | schémas et index MongoDB, routes de lecture, webhook |
| `config/known-x-accounts.txt` | comptes X de confiance |

## Lancer

**L'API d'abord** : elle crée les index que le worker attend au démarrage. Il faut un MongoDB, Node ≥ 22.22, Bun 1.4 et Rust.

```sh
cd memecoin
cp .env.example .env            # puis remplir, voir ci-dessous
set -a; . ./.env; set +a        # le worker ne lit pas le fichier lui-même

(cd api && bun install --frozen-lockfile --ignore-scripts && bun run dev)   # http://localhost:3001/api/memecoin/docs
cargo run -p memecoin-worker                         # dans un autre terminal, .env chargé aussi
(cd ../frontend && bun run dev)                      # http://localhost:5173/memecoin
```

## Ce qui marche selon la configuration

| Variables | Ce qu'elles activent |
|---|---|
| `MONGODB_URI`, `ADMIN_API_TOKEN`, `HELIUS_WEBHOOK_AUTH_SECRET` (32 caractères au moins) | obligatoires pour l'API ; sans rien d'autre, le worker enregistre les nouveaux tokens |
| `HELIUS_WS_URL` | courbes en direct, filtres, score, page Opportunités ; sans elle, pas de note de hype (volume jamais mesuré) |
| `PAPER_ENABLED=true` | en plus : une position simulée par nouveau token, page Résultats |
| `HELIUS_API_KEY`, `PUBLIC_BASE_URL`, `HELIUS_WEBHOOK_SYNC=true` | achats des portefeuilles suivis : le worker crée le webhook Helius |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | un message Telegram quand les filtres approuvent un token et quand un portefeuille suivi achète |
| `TWEET_LOOKUP_PROVIDER` (`oembed` par défaut) | vérification des tweets ; `none` l'éteint |

Toutes les variables et leurs valeurs par défaut : [`.env.example`](.env.example). Limites et coûts des services : [`docs/fournisseurs.md`](docs/fournisseurs.md).

Suivre un portefeuille (adresse publique seulement) :

```sh
curl -X POST localhost:3001/api/memecoin/watched-wallets \
  -H "Authorization: Bearer $ADMIN_API_TOKEN" -H 'Content-Type: application/json' -d '{"address":"<adresse publique>"}'
```

## Ce que la base garde

| Donnée | Durée |
|---|---|
| Snapshots de courbe | tous pendant `SNAPSHOT_RAW_DAYS` (7 jours), puis un par minute, sans limite |
| Événements Helius traités | 7 jours |
| Prix relus après le dernier verdict (1 min, 5 min, 1 h, 24 h) | 30 jours ; le rapport porte sur les 7 derniers |
| Tokens, verdicts, achats, rapports de tweets | sans limite |

Les effacements sont faits par MongoDB (index TTL) : aucune tâche à lancer.

## Vérifier

```sh
cargo fmt --all --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace
MONGODB_TEST_URI=mongodb://localhost:27017 cargo test -p memecoin-worker -- --ignored   # écrit dans des bases de test
(cd api && bun run typecheck && bun run lint && bun run test)   # `bun run test`, jamais `bun test` ; Docker requis
```

## Pas fait

- Options de la spec : analyse narrative par LLM, recherche X par xAI.
- Jamais essayé avec une vraie clé Helius : flux de courbes, lecture des trades, webhook. Ni avec un vrai bot Telegram.
