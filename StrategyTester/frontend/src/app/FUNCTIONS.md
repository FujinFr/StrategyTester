# frontend/src/app — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

Routes are declared in `src/main.tsx` (`createBrowserRouter`), memecoin routes in features/memecoin/routes.tsx.

## App.tsx
- `App()` — layout: sticky top bar (brand, NavLink Backtest / Texte (IA), `SectionLink` Memecoins / Paper → /memecoin/portfolio, lit by `memecoinSection`) + `<main>` with `<Outlet/>` ✅
  - `memecoinSection(pathname)` → nav-sections.ts — `'paper'` under /memecoin/portfolio, /memecoin/positions and /memecoin/performance, `'tokens'` elsewhere under /memecoin, else null; case-insensitive ✅

## HomePage.tsx
- `HomePage()` — landing: PageHeader + 2 Buttons ✅
