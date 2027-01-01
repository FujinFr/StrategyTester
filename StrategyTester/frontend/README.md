# Front (React 19, Vite, MUI)

Toutes les pages : backtester, compte, memecoins. Lancement de l'ensemble : [`README.md`](../../README.md) à la racine.

| Commande | Effet |
|---|---|
| `bun run dev` | :5173 ; Vite envoie `/api/*` vers les trois API |
| `bun run storybook` | composants communs, :6006 |
| `bun run lint` · `bun run test` · `bun run build` | les vérifications de la CI |

```
src/app/                 routes et mise en page : le seul endroit qui assemble les domaines
src/common/              composants, styles et appels HTTP sans mot métier ; n'importe jamais features/
src/features/<domaine>/  api · hooks · components · pages · utils · types
```

Aucun import entre `features/backtest` et `features/memecoin` : ils iront dans deux dépôts. Les textes de l'application sont en anglais.
