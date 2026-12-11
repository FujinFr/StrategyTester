# modules/paper — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub: throws 'TODO') · `→ path` = defined in another file.

## controllers/paper.controller.ts
- `PaperController` — GET /portfolio, /positions, /performance · POST /paper-trading/start|stop ⬜ (no route yet)

## services/paper.service.ts
- `PaperService.start(mode)` — 409 if already active ⬜ → `PaperRepository.setMode`
- `PaperService.stop()` ⬜ → `PaperRepository.setMode`

## repositories/paper.repository.ts
- `portfolio()` · `positions(open)` · `performance()` · `setMode(mode)` ⬜
