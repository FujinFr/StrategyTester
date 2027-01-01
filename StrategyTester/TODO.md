# Ce qui reste à faire

Le code prévu est écrit. Présentation : [`README.md`](../README.md) · écrans : [`STATUS.md`](../STATUS.md).

## À essayer en vrai
- ⬜ Memecoin avec une clé Helius (courbes, trades, webhook), puis relever les crédits consommés dans les logs.
- ⬜ Une phrase avec un vrai modèle : `OLLAMA_MODEL=… make smoke-ollama`.
- ⬜ Connexion Google, connexion Apple, e-mails.
- ⬜ Remplir `memecoin/config/known-x-accounts.txt` (comptes X de confiance).

## Docker et mise en ligne
- ⬜ Ajouter à `docker-compose.yml` : MongoDB, `accounts`, l'API et le worker memecoin. Sans `accounts`, les API répondent 503.
- ⬜ Image du backend : lui donner `RULE_SCHEMA_PATH` et le dossier `schema/`, sans quoi elle ne démarre pas ; donner aussi `HYPERLIQUID_INFO_URL`, `OLLAMA_URL` et `OLLAMA_MODEL` au conteneur.
- ⬜ nginx devant les quatre services (le front n'appelle que des URL relatives).
- ❓ Image du worker Rust : `cargo build --release` suffit. `cargo build-bpf` (devenu `build-sbf`) compile un programme déployé sur Solana, pas un binaire de conteneur.

## Pièges à connaître
- **Le contrat C++ ↔ TypeScript** : `engine/include/engine_api.h` fait foi. Miroirs : `backend/src/engine/interfaces/engine.interface.ts` (codes, tableaux) et `providers/native-engine.provider.ts` (signatures). Un champ change = ces fichiers changent ensemble.
- **NestJS 11, pas 12** : la 12 n'est livrée qu'en ESM, et Jest le gère mal. Dependabot bloque les majeures `@nestjs/*`.
- **PumpPortal** : `subscribeTokenTrade` est payant (0,01 SOL les 10 000 messages), contrairement à la spec.
