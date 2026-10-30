# memecoin/api/src/modules/paper — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## paper.controller.ts
- `paperController` — GET /portfolio, /positions, /performance · POST /paper-trading/start|stop ⬜

## paper.service.ts
- `PaperService.start(mode)` — 409 if already active ⬜ → `PaperRepository.setMode`
- `PaperService.stop()` ⬜ → `PaperRepository.setMode`

## paper.repository.ts
- `portfolio()` · `positions(open)` · `performance()` · `setMode(mode)` ⬜
